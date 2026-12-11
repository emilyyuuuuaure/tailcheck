"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { readAddress } from "@/lib/address";
import { ageFrom, pct, usd } from "@/lib/format";
import { EXAMPLE_MINT, EXAMPLE_MINT_SYMBOL } from "@/lib/majors";
import type { DiscoverCard, DiscoverResponse } from "@/lib/types";

type RailTab = "trending" | "newest";

export function HomeScreen() {
  const router = useRouter();
  const [mint, setMint] = useState("");
  const [error, setError] = useState("");
  const [discover, setDiscover] = useState<DiscoverResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [railTab, setRailTab] = useState<RailTab>("trending");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    fetch("/api/discover")
      .then(async (response) => {
        const body = (await response.json()) as DiscoverResponse;
        if (cancelled) return;
        setDiscover(body);
        if (!response.ok || body.error) setFailed(true);
      })
      .catch(() => {
        if (!cancelled) {
          setDiscover({
            mode: "public",
            modeLabel: "Public CoinGecko / GeckoTerminal API",
            fetchedAt: new Date().toISOString(),
            trending: [],
            newest: [],
            notices: [],
            calls: [],
            error: "Could not reach the Tailcheck server.",
          });
          setFailed(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const address = readAddress(mint);
    if (!address) {
      setError("Paste a Solana mint address. It looks like a long base58 string.");
      return;
    }
    router.push(`/check/${address}`);
  }

  return (
    <>
      <section className="tool-head" aria-labelledby="home-title">
        <h1 id="home-title" className="tool-title">
          Check a Solana token
        </h1>
        <form className="check-form" onSubmit={submit}>
          <label htmlFor="mint">Token mint</label>
          <div className="mint-row">
            <input
              id="mint"
              name="mint"
              value={mint}
              autoComplete="off"
              spellCheck={false}
              placeholder="Solana mint address"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "mint-error" : undefined}
              onChange={(event) => {
                setMint(event.target.value);
                setError("");
              }}
            />
            <button className="primary" type="submit">
              Check this token
            </button>
          </div>
          {error ? (
            <p className="inline-error" id="mint-error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="chips">
            <span>Try a known mint:</span>
            <Link className="ghost" href={`/check/${EXAMPLE_MINT}`}>
              {EXAMPLE_MINT_SYMBOL}
            </Link>
            <span className="hint">No wallet needed for a single check.</span>
          </div>
        </form>
      </section>

      {loading || (discover?.modeLabel && !failed) ? (
        <p className="mode-line" role={loading ? "status" : undefined}>
          {loading
            ? "Loading Solana pools from CoinGecko…"
            : `Source: ${discover?.modeLabel}. Figures below link to the pool they came from.`}
        </p>
      ) : null}
      {!loading && discover?.error ? (
        <div className="notices discover-error" role="alert">
          <p>{discover.error}</p>
          <button type="button" className="ghost" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </div>
      ) : null}
      {discover?.notices?.length ? (
        <ul className="notices">
          {discover.notices.map((notice) => (
            <li key={notice}>{notice}</li>
          ))}
        </ul>
      ) : null}

      {!loading && !failed ? (
        <>
          <div className="rail-toggle" role="tablist" aria-label="Pool lists">
            <button
              type="button"
              role="tab"
              id="tab-trending"
              aria-selected={railTab === "trending"}
              aria-controls="panel-trending"
              tabIndex={railTab === "trending" ? 0 : -1}
              onClick={() => setRailTab("trending")}
              onKeyDown={(event) => {
                if (event.key === "ArrowRight" || event.key === "ArrowDown") {
                  event.preventDefault();
                  setRailTab("newest");
                  document.getElementById("tab-newest")?.focus();
                }
              }}
            >
              Trending
            </button>
            <button
              type="button"
              role="tab"
              id="tab-newest"
              aria-selected={railTab === "newest"}
              aria-controls="panel-newest"
              tabIndex={railTab === "newest" ? 0 : -1}
              onClick={() => setRailTab("newest")}
              onKeyDown={(event) => {
                if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
                  event.preventDefault();
                  setRailTab("trending");
                  document.getElementById("tab-trending")?.focus();
                }
              }}
            >
              New
            </button>
          </div>
          <div className="rails">
            <div
              className={railTab === "trending" ? "rail-panel is-active" : "rail-panel"}
              id="panel-trending"
              role="tabpanel"
              aria-labelledby="tab-trending"
              hidden={false}
              data-mobile-hidden={railTab !== "trending" ? "true" : undefined}
            >
              <Rail
                title="Moving on Solana"
                caption="Trending pools from CoinGecko. Busy is not the same as safe."
                cards={discover?.trending ?? []}
                showEmpty={!loading && !failed}
              />
            </div>
            <div
              className={railTab === "newest" ? "rail-panel is-active" : "rail-panel"}
              id="panel-newest"
              role="tabpanel"
              aria-labelledby="tab-newest"
              hidden={false}
              data-mobile-hidden={railTab !== "newest" ? "true" : undefined}
            >
              <Rail
                title="Just created"
                caption="The newest Solana pools on CoinGecko’s list."
                cards={discover?.newest ?? []}
                showEmpty={!loading && !failed}
              />
            </div>
          </div>
        </>
      ) : null}
    </>
  );
}

function Rail({
  title,
  caption,
  cards,
  showEmpty,
}: {
  title: string;
  caption: string;
  cards: DiscoverCard[];
  showEmpty: boolean;
}) {
  return (
    <section className="rail">
      <div className="rail-head">
        <h2>{title}</h2>
        <p className="caption">{caption}</p>
      </div>
      {showEmpty && cards.length === 0 ? <p className="loading">No pools returned.</p> : null}
      {cards.length ? (
        <div className="pool-list" role="table" aria-label={title}>
          <div className="pool-list-head" role="row">
            <span role="columnheader">Pool</span>
            <span role="columnheader" className="num">
              Pool cash
            </span>
            <span role="columnheader">Age</span>
            <span role="columnheader" className="num">
              24h
            </span>
            <span role="columnheader">DEX</span>
            <span role="columnheader" className="sr-only">
              Source
            </span>
          </div>
          {cards.map((card) => (
            <article key={card.poolAddress} className="pool-row" role="row">
              <Link className="pool-name" role="cell" href={`/check/${card.mint}`}>
                {card.poolName}
              </Link>
              <span className="pool-cash num" role="cell">
                <span className="k">Cash</span> <b>{usd(card.reserveUsd)}</b>
              </span>
              <span className="pool-age" role="cell">
                <span className="k">Age</span> <b>{ageFrom(card.createdAt)}</b>
              </span>
              <span
                className={`pool-change num ${card.priceChangeH24 != null && card.priceChangeH24 < 0 ? "down" : "up"}`}
                role="cell"
              >
                <span className="k">24h</span> <b>{pct(card.priceChangeH24)}</b>
              </span>
              <span className="pool-dex" role="cell">
                {card.dex ?? "—"}
              </span>
              <div className="pool-actions" role="cell">
                <a className="text-link" href={card.poolHref} target="_blank" rel="noreferrer">
                  Pool source
                </a>
              </div>
            </article>
          ))}
        </div>
      ) : null}
    </section>
  );
}
