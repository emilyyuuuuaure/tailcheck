"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { readAddress } from "@/lib/address";
import { EXAMPLE_MINT } from "@/lib/majors";

interface ActionPreview {
  title?: string;
  description?: string;
  icon?: string;
  links?: { actions?: Array<{ label?: string; type?: string }> };
  message?: string;
}

export function BlinkStudio({ initialMint, origin }: { initialMint: string; origin: string }) {
  const [mint, setMint] = useState(initialMint);
  const [preview, setPreview] = useState<ActionPreview | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState("");

  const address = readAddress(mint);
  const actionUrl = useMemo(() => {
    if (!origin || !address) return "";
    return `${origin}/api/actions/check/${address}`;
  }, [origin, address]);
  const dialUrl = actionUrl ? `https://dial.to/?action=${encodeURIComponent(actionUrl)}` : "";
  const pageUrl = address && origin ? `${origin}/check/${address}` : "";

  useEffect(() => {
    if (readAddress(initialMint)) {
      void load(initialMint);
    }
    // load is stable enough for the first paint of a shared link
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialMint]);

  async function load(value: string) {
    const next = readAddress(value);
    if (!next) {
      setError("Paste a Solana mint first.");
      setPreview(null);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/actions/check/${next}`);
      const body = (await response.json()) as ActionPreview;
      if (!response.ok) {
        setPreview(null);
        setError(body.message || "The Blink did not load.");
        return;
      }
      setPreview(body);
    } catch {
      setError("Could not load the Blink.");
    } finally {
      setLoading(false);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void load(mint);
  }

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
    } catch {
      setCopied("");
    }
  }

  return (
    <section className="page-head blink-page">
      <h1 className="tool-title">Blink share</h1>
      <p className="lede compact">
        A Blink is a link that a Solana wallet can show as a card. This card shows the Tailcheck result from
        CoinGecko. It can open the full report, or add a short note on Solana&apos;s test network. The note does not
        swap or send tokens.
      </p>

      <div className="blink-layout">
        <div className="blink-left">
          <form className="blink-form" onSubmit={onSubmit}>
            <label htmlFor="blink-mint">Token mint</label>
            <div className="mint-row">
              <textarea
                id="blink-mint"
                className="mint-wrap"
                value={mint}
                spellCheck={false}
                rows={2}
                placeholder="Solana mint address"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "blink-error" : undefined}
                onChange={(event) => {
                  setMint(event.target.value.replace(/\s+/g, ""));
                  setError("");
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void load(mint);
                  }
                }}
              />
              <button className="primary" type="submit">
                {loading ? "Loading…" : "Preview the Blink"}
              </button>
            </div>
            <div className="chips">
              <button
                type="button"
                className="ghost"
                onClick={() => {
                  setMint(EXAMPLE_MINT);
                  void load(EXAMPLE_MINT);
                }}
              >
                Use BONK
              </button>
            </div>
            {error ? (
              <p className="inline-error" id="blink-error" role="alert">
                {error}
              </p>
            ) : null}
          </form>

          <div className="blink-share">
            <h2>Share</h2>
            <p className="hint">Copy this link to share the check. The card link opens the same card in a browser.</p>
            <p className="mono">
              {actionUrl ? <BreakablePath value={actionUrl} /> : "Add a mint to build the link."}
            </p>
            <div className="chips">
              <button type="button" className="ghost" disabled={!actionUrl} onClick={() => copy(actionUrl, "action")}>
                {copied === "action" ? "Copied share link" : "Copy share link"}
              </button>
              <button type="button" className="ghost" disabled={!dialUrl} onClick={() => copy(dialUrl, "dial")}>
                {copied === "dial" ? "Copied card link" : "Copy card link"}
              </button>
              {pageUrl ? (
                <a className="ghost" href={pageUrl}>
                  Open the report
                </a>
              ) : null}
            </div>
            <h2>What the buttons do</h2>
            <ul>
              <li>
                <strong>Open the full report</strong> opens the Tailcheck page. You do not need to sign anything.
              </li>
              <li>
                <strong>Stamp a devnet memo</strong> adds a short note with the result and the token address on
                Solana&apos;s test network. It may cost a small test-network fee. It does not move tokens.
              </li>
            </ul>
            <p className="hint">The note is written on the test network. The result on the card uses live CoinGecko data.</p>
          </div>
        </div>

        <div className="blink-card" aria-live="polite">
          {preview?.icon ? <img className="icon" src={preview.icon} alt="" /> : null}
          <h2>{preview?.title || "Blink preview"}</h2>
          <p>
            {preview?.description ||
              "Load a mint to see the card a wallet would show."}
          </p>
          <div className="blink-actions">
            {(preview?.links?.actions ?? []).map((action) => (
              <span key={action.label}>
                {action.label}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function BreakablePath({ value }: { value: string }) {
  const parts = value.split(/(?<=\/)/);
  return (
    <>
      {parts.map((part, index) => (
        <span key={`${index}-${part}`}>
          {part}
          <wbr />
        </span>
      ))}
    </>
  );
}
