"use client";

import { WalletAdapterNetwork } from "@solana/wallet-adapter-base";
import { ConnectionProvider, useWallet, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider, WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { CoinbaseWalletAdapter } from "@solana/wallet-adapter-coinbase";
import { PhantomWalletAdapter } from "@solana/wallet-adapter-phantom";
import { SolflareWalletAdapter } from "@solana/wallet-adapter-solflare";
import { TrustWalletAdapter } from "@solana/wallet-adapter-trust";
import Link from "next/link";
import { ComponentType, FormEvent, ReactNode, useEffect, useMemo, useState } from "react";
import { readAddress } from "@/lib/address";
import { precise, shortAddress } from "@/lib/format";
import { EXAMPLE_WALLET } from "@/lib/majors";
import type { HoldingsResponse, Report, Stance } from "@/lib/types";
import "@solana/wallet-adapter-react-ui/styles.css";

type Cluster = "mainnet-beta" | "devnet";

const defaultCluster: Cluster =
  process.env.NEXT_PUBLIC_SOLANA_CLUSTER === "devnet" ? "devnet" : "mainnet-beta";

export default function WalletApp() {
  // The cluster comes from NEXT_PUBLIC_SOLANA_CLUSTER (mainnet-beta unless set to devnet); there is no on-page switch.
  const [cluster] = useState<Cluster>(defaultCluster);
  const endpoint =
    cluster === "devnet"
      ? "https://api.devnet.solana.com"
      : process.env.NEXT_PUBLIC_SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
  const network = cluster === "devnet" ? WalletAdapterNetwork.Devnet : WalletAdapterNetwork.Mainnet;
  const wallets = useMemo(
    () => [
      new PhantomWalletAdapter(),
      new SolflareWalletAdapter({ network }),
      new TrustWalletAdapter(),
      new CoinbaseWalletAdapter(),
    ],
    [network],
  );

  /* The adapter's modal marks itself aria-modal but leaves keyboard focus on the "Select Wallet" trigger
     behind it, so Tab walks the page underneath. While the modal is open: move focus into it, make the page
     behind it inert, keep Tab inside it, and give focus back to the trigger when it closes (Esc included). */
  useEffect(() => {
    const pageRegions = () =>
      Array.from(document.querySelectorAll<HTMLElement>("body > header, body > main, body > footer"));
    let opener: HTMLElement | null = null;
    let wasOpen = false;
    const sync = () => {
      const modal = document.querySelector<HTMLElement>(".wallet-adapter-modal");
      if (modal && !wasOpen) {
        wasOpen = true;
        opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        pageRegions().forEach((el) => el.setAttribute("inert", ""));
        const first =
          modal.querySelector<HTMLElement>(".wallet-adapter-modal-list .wallet-adapter-button") ??
          modal.querySelector<HTMLElement>(".wallet-adapter-modal-button-close");
        first?.focus();
      } else if (!modal && wasOpen) {
        wasOpen = false;
        pageRegions().forEach((el) => el.removeAttribute("inert"));
        if (opener && document.contains(opener)) opener.focus();
        opener = null;
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const modal = document.querySelector<HTMLElement>(".wallet-adapter-modal");
      if (!modal) return;
      const focusable = Array.from(
        modal.querySelectorAll<HTMLElement>('button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'),
      ).filter((el) => el.tabIndex >= 0 && el.getClientRects().length > 0);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (!(active instanceof HTMLElement) || !modal.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      }
    };
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener("keydown", onKeyDown, true);
    sync();
    return () => {
      observer.disconnect();
      document.removeEventListener("keydown", onKeyDown, true);
      pageRegions().forEach((el) => el.removeAttribute("inert"));
    };
  }, []);

  const SolanaConnection = ConnectionProvider as unknown as ComponentType<{
    endpoint: string;
    children?: ReactNode;
  }>;
  const SolanaWallets = WalletProvider as unknown as ComponentType<{
    wallets: typeof wallets;
    autoConnect?: boolean;
    children?: ReactNode;
  }>;
  const SolanaModal = WalletModalProvider as unknown as ComponentType<{ children?: ReactNode }>;

  return (
    <SolanaConnection endpoint={endpoint} key={endpoint}>
      <SolanaWallets wallets={wallets} autoConnect>
        <SolanaModal>
          <WalletScan cluster={cluster} />
        </SolanaModal>
      </SolanaWallets>
    </SolanaConnection>
  );
}

function WalletScan({ cluster }: { cluster: Cluster }) {
  const { publicKey } = useWallet();
  const [pasted, setPasted] = useState("");
  const [holdings, setHoldings] = useState<HoldingsResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reports, setReports] = useState<Record<string, Report | { error: string }>>({});
  const [checking, setChecking] = useState<string | null>(null);

  useEffect(() => {
    setHoldings(null);
    setReports({});
  }, [cluster]);

  async function scan(address: string) {
    setBusy(true);
    setError("");
    setReports({});
    setHoldings(null);
    try {
      const response = await fetch("/api/wallet/holdings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address, cluster }),
      });
      const body = (await response.json()) as HoldingsResponse;
      if (body.error) {
        setError(body.error);
        setHoldings(body);
        return;
      }
      setHoldings(body);
      const targets = body.tokens.filter((token) => !token.widelyTraded).slice(0, 1);
      for (const token of targets) {
        await checkOne(token.mint);
      }
    } catch {
      setError("The wallet scan did not finish.");
    } finally {
      setBusy(false);
      setChecking(null);
    }
  }

  async function checkOne(mint: string) {
    setChecking(mint);
    try {
      const response = await fetch(`/api/report/${mint}`);
      const body = (await response.json()) as Report;
      setReports((current) => ({ ...current, [mint]: body.error && !body.stance ? { error: body.error } : body }));
      if (body.error && /rate limit/i.test(body.error)) {
        setError(body.error);
        return;
      }
    } catch {
      setReports((current) => ({ ...current, [mint]: { error: "Could not reach Tailcheck." } }));
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const address = readAddress(pasted);
    if (!address) {
      setError("Paste a Solana wallet address.");
      return;
    }
    void scan(address);
  }

  const orderedTokens = useMemo(() => {
    if (!holdings?.tokens) return [];
    const longTail = holdings.tokens.filter((token) => !token.widelyTraded);
    const majors = holdings.tokens.filter((token) => token.widelyTraded);
    return [...longTail, ...majors];
  }, [holdings]);

  return (
    <section className="page-head wallet-page">
      <h1 className="tool-title">Wallet holdings</h1>
      <p className="lede compact">
        Connect Phantom, Solflare, Trust, or Coinbase, or paste any public address. Tailcheck reads token
        accounts from Solana and runs the same pre-swap check on the long-tail ones. Nothing is signed and no
        funds move.
      </p>

      <div className="wallet-controls">
        <div className="wallet-connect">
          <WalletMultiButton />
          {publicKey ? (
            <p className="hint connected-line">
              Connected <span className="mono">{shortAddress(publicKey.toBase58(), 6, 6)}</span>
            </p>
          ) : (
            <p className="hint">The button opens Phantom and the other installed wallets.</p>
          )}
          <button
            className="primary"
            type="button"
            disabled={!publicKey || busy}
            onClick={() => publicKey && scan(publicKey.toBase58())}
          >
            Scan connected wallet
          </button>
          {!publicKey ? <p className="hint">Connect a wallet before scanning.</p> : null}
        </div>
        <form className="wallet-paste" onSubmit={onSubmit}>
          <label className="field-label" htmlFor="wallet-address">
            Or paste an address
          </label>
          <div className="mint-row">
            <input
              id="wallet-address"
              value={pasted}
              spellCheck={false}
              placeholder="Solana wallet address"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "wallet-error" : undefined}
              onChange={(event) => {
                setPasted(event.target.value);
                setError("");
              }}
            />
            <button className="primary" type="submit" disabled={busy}>
              {busy ? "Scanning…" : "Scan address"}
            </button>
          </div>
          <div className="chips">
            <button
              type="button"
              className="ghost"
              onClick={() => {
                setPasted(EXAMPLE_WALLET);
                void scan(EXAMPLE_WALLET);
              }}
            >
              Load example wallet
            </button>
          </div>
        </form>
      </div>

      {error ? (
        <p className="inline-error" id="wallet-error" role="alert">
          {error}
        </p>
      ) : null}
      {checking ? <p className="loading">Checking {shortAddress(checking, 4, 4)}…</p> : null}

      {holdings && !holdings.error ? (
        <div className="holdings-block">
          <h2 className="section-title tight">
            {precise(holdings.sol)} SOL
            <span className="symbol"> · {holdings.totalNonZero} token accounts</span>
          </h2>
          {holdings.truncated ? (
            <p className="hint">
              Long-tail mints that are worth checking come first, then widely traded assets. Up to 12 long-tail
              mints are listed; the rest are counted but not listed.
            </p>
          ) : null}
          {holdings.hiddenDust ? <p className="hint">{holdings.hiddenDust} dust balances were hidden.</p> : null}
          <p className="hint">
            The first long-tail token is checked automatically. The public CoinGecko API only allows a few calls
            a minute, so the rest wait for a click.
          </p>
          <div className="holdings-table-wrap">
            <table className="holdings-table">
              <thead>
                <tr>
                  <th scope="col">Token</th>
                  <th scope="col">Balance</th>
                  <th scope="col">Reading</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {orderedTokens.map((token) => {
                  const result = reports[token.mint];
                  const report = result && "stance" in result ? result : null;
                  const rowError = result && "error" in result && !("stance" in result) ? result.error : null;
                  return (
                    <tr key={token.mint}>
                      <td>
                        <strong>{token.widelyTraded || shortAddress(token.mint, 6, 6)}</strong>
                        <div className="meta">
                          {token.widelyTraded ? (
                            <span className="mono">{shortAddress(token.mint, 6, 6)}</span>
                          ) : null}
                          {report?.token?.symbol && report.token.symbol !== "—" ? (
                            <span>{report.token.symbol}</span>
                          ) : null}
                          {token.widelyTraded ? <span>Widely traded</span> : <span>Long-tail</span>}
                        </div>
                        {report?.headline ? <p className="row-note">{report.headline}</p> : null}
                        {rowError ? <p className="inline-error">{rowError}</p> : null}
                      </td>
                      <td className="num mono">{precise(token.amount)}</td>
                      <td>{report?.stance ? <StanceBadge stance={report.stance} /> : <span className="hint">—</span>}</td>
                      <td className="actions">
                        <button
                          type="button"
                          className="text-link"
                          onClick={() => checkOne(token.mint)}
                          disabled={busy || checking === token.mint}
                        >
                          Check
                        </button>
                        <Link className="text-link" href={`/check/${token.mint}`}>
                          Open report
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function StanceBadge({ stance }: { stance: Stance }) {
  const label = stance === "clear" ? "Clear" : stance === "caution" ? "Caution" : stance === "avoid" ? "Avoid" : "Incomplete";
  return <span className={`badge ${stance}`}>{label}</span>;
}
