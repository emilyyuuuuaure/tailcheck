"use client";

import Link from "next/link";
import { useEffect, useState, type KeyboardEvent } from "react";
import { readAddress } from "@/lib/address";
import { ageFrom, cleanLabel, precise, shortAddress, usd, when } from "@/lib/format";
import { solscanToken } from "@/lib/links";
import { THRESHOLDS } from "@/lib/stance";
import type { Check, Level, Report, Stance } from "@/lib/types";

export function ReportScreen({ mint }: { mint: string }) {
  const address = readAddress(mint);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // null = nothing chosen yet (use the default), "" = closed on phone, otherwise a check id
  const [openCheck, setOpenCheck] = useState<string | null>(null);
  const [narrow, setNarrow] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(max-width: 880px)");
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!address) return;
    let cancelled = false;
    setError("");
    setReport(null);
    fetch(`/api/report/${address}`)
      .then(async (response) => {
        const body = (await response.json()) as Report;
        if (!cancelled) setReport(body);
      })
      .catch(() => {
        if (!cancelled) setError("Could not reach Tailcheck.");
      });
    return () => {
      cancelled = true;
    };
  }, [address, attempt]);

  if (!address) {
    return (
      <section className="panel">
        <h1>That mint does not look right.</h1>
        <p>Solana mints are base58 addresses, usually 32 to 44 characters.</p>
        <Link className="primary" href="/">
          Try another
        </Link>
      </section>
    );
  }

  if (error) {
    return (
      <section className="panel">
        <h1>The check did not run.</h1>
        <p>{error}</p>
        <div className="chips">
          <button type="button" className="primary" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
          <Link className="ghost" href="/">
            Back
          </Link>
        </div>
      </section>
    );
  }

  if (!report) {
    return (
      <p className="loading">
        Reading CoinGecko for this mint. Public calls are slow on purpose so we do not invent a result.
      </p>
    );
  }

  if (!report.ok || !report.stance) {
    return (
      <section className="panel">
        <h1>{report.headline || "CoinGecko did not return this token."}</h1>
        <p>{report.error || report.detail}</p>
        <p className="mono">{shortAddress(address, 8, 8)}</p>
        <Link className="ghost" href="/">
          Back
        </Link>
      </section>
    );
  }

  async function copyMint() {
    try {
      await navigator.clipboard.writeText(address!);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  const checks = report.checks;
  const attention = checks.find((check) => check.level !== "pass") ?? checks[0];
  // on desktop a check is always selected; "" (closed) only means something on phone
  const selectedId = openCheck === null || (openCheck === "" && !narrow) ? (attention?.id ?? null) : openCheck;
  const selected = checks.find((check) => check.id === selectedId) ?? attention ?? null;

  function selectCheck(id: string) {
    if (narrow && selectedId === id) {
      // phone: tapping the open row closes its details again
      setOpenCheck("");
      return;
    }
    setOpenCheck(id);
  }

  function onRowKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (narrow) return;
    let next = -1;
    if (event.key === "ArrowDown") next = Math.min(index + 1, checks.length - 1);
    else if (event.key === "ArrowUp") next = Math.max(index - 1, 0);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = checks.length - 1;
    if (next < 0) return;
    event.preventDefault();
    setOpenCheck(checks[next].id);
    document.getElementById(`check-tab-${checks[next].id}`)?.focus();
  }

  const hasAbout = Boolean(report.token?.description || report.token?.websites?.length || report.token?.twitter);

  return (
    <article className="report">
      <header className="report-top">
        <div className="token-line">
          {report.token?.imageUrl ? <img src={report.token.imageUrl} alt="" /> : null}
          <div>
            <h1>{report.token?.name || "Unknown token"}</h1>
            <div className="symbol">{report.token?.symbol}</div>
          </div>
        </div>
        <p className="verdict-line">
          <span className={`verdict-word ${report.stance}`}>{labelFor(report.stance)}</span>
          <span className="verdict-sep" aria-hidden="true">
            ·
          </span>
          <span className="headline">{report.headline}</span>
        </p>
        {report.detail ? <p className="detail">{report.detail}</p> : null}
        <div className="report-links">
          <button
            type="button"
            className="text-link copy-mint"
            onClick={copyMint}
            aria-label={copied ? "Mint copied" : `Copy mint ${shortAddress(address, 6, 6)}`}
          >
            <span className="copy-mint-label" aria-hidden="true">
              {copied ? "Copied" : "Copy mint"}
            </span>
            <span className="mono" aria-hidden="true">
              {shortAddress(address, 6, 6)}
            </span>
          </button>
          <a className="text-link" href={report.token?.tokenHref} target="_blank" rel="noreferrer">
            Token on GeckoTerminal
          </a>
          {report.token?.coinHref ? (
            <a className="text-link" href={report.token.coinHref} target="_blank" rel="noreferrer">
              CoinGecko coin
            </a>
          ) : null}
          <a className="text-link" href={solscanToken(address)} target="_blank" rel="noreferrer">
            Solscan
          </a>
          <Link className="text-link" href={`/blink?mint=${address}`}>
            Share as a Blink
          </Link>
        </div>
        <p className="mode-line">
          {report.modeLabel}
          {report.partial ? " · some calls did not come back, so this reading is partial." : ""}
          {report.token?.gtVerified
            ? " · GeckoTerminal marks the metadata verified."
            : " · Unverified metadata is not treated as fact."}
        </p>
      </header>

      {report.token?.isNsfw ? (
        <div className="notices">
          CoinGecko flagged this name or symbol as NSFW, so the label is hidden. The checks still use the mint.
        </div>
      ) : null}
      {report.token?.nameWasSpoofed ? (
        <div className="notices">
          The name contained hidden direction characters. They were removed so it cannot be disguised.
        </div>
      ) : null}
      {report.notices.length ? (
        <ul className="notices">
          {report.notices.map((notice) => (
            <li key={notice}>{notice}</li>
          ))}
        </ul>
      ) : null}

      <div className="check-split" data-narrow={narrow ? "true" : "false"}>
        <section className="check-nav" aria-labelledby="checks-title">
          <div className="check-nav-head">
            <h2 className="section-title tight" id="checks-title">
              Checks
            </h2>
            <span className="check-count">{countLine(checks)}</span>
          </div>
          <ul
            className="check-rows"
            role={narrow ? undefined : "tablist"}
            aria-orientation={narrow ? undefined : "vertical"}
            aria-labelledby={narrow ? undefined : "checks-title"}
          >
            {checks.map((check, index) => {
              const isSelected = check.id === selectedId;
              return (
                <li key={check.id} className={`check-row-item${isSelected ? " is-selected" : ""}`} role={narrow ? undefined : "presentation"}>
                  <button
                    type="button"
                    id={`check-tab-${check.id}`}
                    className={`check-row ${check.level}${isSelected ? " is-selected" : ""}`}
                    onClick={() => selectCheck(check.id)}
                    onKeyDown={(event: KeyboardEvent<HTMLButtonElement>) => onRowKey(event, index)}
                    role={narrow ? undefined : "tab"}
                    aria-selected={narrow ? undefined : isSelected}
                    aria-expanded={narrow ? isSelected : undefined}
                    aria-controls={narrow ? `check-inline-${check.id}` : "check-panel"}
                    tabIndex={narrow ? undefined : isSelected ? 0 : -1}
                  >
                    <span className="check-row-title">{check.title}</span>
                    <span className="check-row-end">
                      <span className={`level ${check.level}`}>{levelWord(check.level)}</span>
                      <span className="check-row-chevron" aria-hidden="true" />
                    </span>
                  </button>
                  {narrow && isSelected ? (
                    <div className="check-inline" id={`check-inline-${check.id}`} role="region" aria-labelledby={`check-tab-${check.id}`}>
                      <CheckBody check={check} hideTitle />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>

        {!narrow && selected ? (
          <section
            className={`check-panel ${selected.level}`}
            id="check-panel"
            role="tabpanel"
            aria-labelledby={`check-tab-${selected.id}`}
            tabIndex={0}
          >
            <CheckBody check={selected} />
          </section>
        ) : null}
      </div>

      <div className="report-folds">
        {hasAbout ? (
          <details className="report-fold">
            <summary>
              <span>About this token</span>
            </summary>
            <div className="report-fold-body">
              {report.token?.description ? <p className="detail">{report.token.description}</p> : null}
              {report.token?.websites?.length || report.token?.twitter ? (
                <div className="report-links">
                  {(report.token.websites ?? []).map((site) => (
                    <a key={site} className="text-link" href={site} target="_blank" rel="noreferrer">
                      {site.replace(/^https?:\/\//, "")}
                    </a>
                  ))}
                  {report.token.twitter ? (
                    <a
                      className="text-link"
                      href={`https://x.com/${report.token.twitter}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      @{report.token.twitter}
                    </a>
                  ) : null}
                </div>
              ) : null}
              <p className="fold-source">
                Description and links come from{" "}
                <a href={report.token?.coinHref || report.token?.tokenHref} target="_blank" rel="noreferrer">
                  {report.token?.coinHref ? "CoinGecko" : "GeckoTerminal"}
                </a>
                .
              </p>
            </div>
          </details>
        ) : null}

        <details className="report-fold">
          <summary>
            <span>The pools</span>
            <span className="fold-meta">{report.pools.length ? `${report.pools.length} from GeckoTerminal` : "none returned"}</span>
          </summary>
          <div className="report-fold-body">
            {report.pools.length === 0 ? <p>No pools were returned.</p> : null}
            <div className="stack">
              {report.pools.map((pool) => (
                <article key={pool.address} className="pool">
                  <strong>{cleanLabel(pool.name) || shortAddress(pool.address, 6, 4)}</strong>
                  <div className="meta">
                    <span>
                      Cash <b>{usd(pool.reserveUsd)}</b>
                    </span>
                    <span>
                      Age <b>{ageFrom(pool.createdAt)}</b>
                    </span>
                    <span>
                      24h volume <b>{usd(pool.volume24hUsd)}</b>
                    </span>
                    <span>Created {when(pool.createdAt)}</span>
                  </div>
                  <a className="text-link" href={pool.href} target="_blank" rel="noreferrer">
                    Open this pool on GeckoTerminal
                  </a>
                </article>
              ))}
            </div>
          </div>
        </details>

        <details className="report-fold">
          <summary>
            <span>The recent tape</span>
            <span className="fold-meta">
              {report.tape ? `${report.tape.sample} trades from CoinGecko` : "did not load"}
            </span>
          </summary>
          <div className="report-fold-body">
            {report.tape ? (
              <>
                <p className="detail">
                  Latest {report.tape.sample} non-anomalous trades from CoinGecko: {report.tape.buys} buys (
                  {usd(report.tape.buyVolumeUsd)}) and {report.tape.sells} sells ({usd(report.tape.sellVolumeUsd)}).
                  {report.tape.anomalousSkipped
                    ? ` ${report.tape.anomalousSkipped} trades CoinGecko marked anomalous were left out.`
                    : ""}
                  {report.tape.trades.length < report.tape.sample
                    ? ` The table lists the latest ${report.tape.trades.length}.`
                    : ""}
                </p>
                <div className="tape-wrap">
                  <table className="tape-table">
                    <thead>
                      <tr>
                        <th scope="col">#</th>
                        <th scope="col">Side</th>
                        <th scope="col" className="num">
                          Size
                        </th>
                        <th scope="col" className="num">
                          When
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.tape.trades.map((trade, index) => (
                        <tr key={`${trade.txHash}-${trade.timestamp}`}>
                          <td className="tape-index">{index + 1}</td>
                          <td className={trade.kind === "sell" ? "down" : "up"}>{trade.kind}</td>
                          <td className="num">{usd(trade.volumeUsd)}</td>
                          <td className="num">{trade.timestamp ? ageFrom(trade.timestamp) + " ago" : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {report.token?.tokenHref ? (
                  <p className="fold-source">
                    Trades from CoinGecko.{" "}
                    <a href={report.token.tokenHref} target="_blank" rel="noreferrer">
                      See this token&apos;s trades on GeckoTerminal
                    </a>
                  </p>
                ) : null}
              </>
            ) : (
              <p>The trade list did not load. No tape numbers are filled in.</p>
            )}
          </div>
        </details>

        {report.topHolders?.length ? (
          <details className="report-fold">
            <summary>
              <span>Largest wallets</span>
              <span className="fold-meta">{report.topHolders.length} from CoinGecko</span>
            </summary>
            <div className="report-fold-body">
              <p className="detail">
                A large row is often the pool itself, not a person. The percentage is from CoinGecko. The address is
                there so you can look.
              </p>
              <div className="stack">
                {report.topHolders.map((holder) => (
                  <div className="pool" key={`${holder.rank}-${holder.address}`}>
                    #{holder.rank} {holder.address ? shortAddress(holder.address, 6, 6) : "Address not returned"} ·{" "}
                    {holder.percentage != null ? `${precise(holder.percentage)}%` : "—"} · {usd(holder.valueUsd)}
                  </div>
                ))}
              </div>
            </div>
          </details>
        ) : null}

        <details className="report-fold rules">
          <summary>
            <span>How this reading is made</span>
          </summary>
          <div className="report-fold-body">

        <p>
          The verdict is Tailcheck&apos;s reading of CoinGecko&apos;s numbers. It is not a CoinGecko score. When
          CoinGecko returns a GeckoTerminal score, it is listed under the price check so the two are not mixed.
        </p>
        <ul>
          <li>A symbol of SOL, USDC, USDT, or BONK on any other mint is a stop. It can be a lookalike.</li>
          <li>
            Pool cash under {usd(THRESHOLDS.liquidityFailUsd)} is a stop. Under {usd(THRESHOLDS.liquidityWarnUsd)}{" "}
            is a warning.
          </li>
          <li>
            A pool under {THRESHOLDS.ageFreshHours} hours old is a warning. Under {THRESHOLDS.ageWarnHours} hours is
            still young.
          </li>
          <li>
            Top 10 wallets at {THRESHOLDS.top10Warn}% or more is a warning. At {THRESHOLDS.top10Fail}% it is a stop.
            Developer holding uses {THRESHOLDS.devWarn}% and {THRESHOLDS.devFail}%.
          </li>
          <li>
            If at least {THRESHOLDS.sellFailMinPrints} swaps in an hour are{" "}
            {Math.round(THRESHOLDS.sellFailShare * 100)}% sells, that is a stop.
          </li>
          <li>
            Fully diluted value is compared with the deepest pool only when that pool is under{" "}
            {usd(THRESHOLDS.fdvWarnOnlyBelowReserveUsd)}. A large token can have a big headline value and still have
            a real pool.
          </li>
          <li>
            A missing mint, freeze, pool, holder, tape, or price check keeps the verdict off Clear. Blank stays blank.
          </li>
        </ul>
      
          </div>
        </details>
      </div>
    </article>
  );
}

function CheckBody({ check, hideTitle }: { check: Check; hideTitle?: boolean }) {
  return (
    <>
      {hideTitle ? null : (
        <div className="check-head">
          <h3>{check.title}</h3>
          <span className={`level ${check.level}`}>{levelWord(check.level)}</span>
        </div>
      )}
      <p className="check-sentence">{check.sentence}</p>
      {check.figures.length ? (
        <dl className="figure-list">
          {check.figures.map((item) => (
            <div className="figure-row" key={`${check.id}-${item.label}`}>
              <dt>{item.label}</dt>
              <dd>
                <strong>{item.value}</strong>
                {item.href ? (
                  <a href={item.href} target="_blank" rel="noreferrer">
                    {item.sourceLabel}
                  </a>
                ) : (
                  <span>{item.sourceLabel}</span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </>
  );
}

function countLine(checks: Check[]): string {
  const n = (level: Level) => checks.filter((check) => check.level === level).length;
  const parts = [`${n("pass")} pass`];
  if (n("warn")) parts.push(`${n("warn")} warning`);
  if (n("fail")) parts.push(`${n("fail")} fail`);
  if (n("unknown")) parts.push(`${n("unknown")} unknown`);
  return parts.join(" · ");
}

function labelFor(stance: Stance): string {
  if (stance === "clear") return "Clear";
  if (stance === "caution") return "Caution";
  if (stance === "avoid") return "Avoid";
  return "Incomplete";
}

function levelWord(level: Level): string {
  if (level === "pass") return "PASS";
  if (level === "warn") return "warning";
  if (level === "fail") return "fail";
  return "unknown";
}
