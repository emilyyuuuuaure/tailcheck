# Tailcheck

**Check a long-tail Solana token before you swap.**

Tailcheck is a pre-swap reading for normal Solana users. Paste a mint, or pick a pool CoinGecko says is trending or just created. You get one page in plain language: a verdict word, Clear, Caution, Avoid, or Incomplete, with a one-line reason, followed by the pool, the mint and freeze switches, holder concentration, recent selling, and the price. Every figure links back to the CoinGecko or GeckoTerminal page it came from. Nothing here moves your funds.

## Screenshots

Home. The mint field is at the top. Below it, two live CoinGecko lists sit side by side on a desktop: pools moving on Solana, and pools just created. Click a pool name to check that token. On a phone, Trending and New tabs show one list at a time.

![Home page with a mint field and two side-by-side lists of live Solana pools](docs/screenshots/01-landing.png)

A real pre-swap report for BONK. The top line shows the token name, the verdict word, and a one-line reason. Below it, the Checks list on the left gives each check's result; click an item to see its details and CoinGecko source link on the right. On a phone the details open under the item you tap. The sections under the checks (token description, pools, recent trades, largest wallets, and how the reading is made) start closed.

![BONK pre-swap report with the verdict Clear, the Checks list, and the honeypot check's details](docs/screenshots/02-report.png)

Wallet scan of the example wallet. Connect Phantom, Solflare, Trust, or Coinbase, or paste any address. Holdings are a table with long-tail tokens first and widely traded ones after. The first long-tail token is checked automatically.

![Wallet holdings table for the example wallet, with an Avoid reading on the first long-tail token](docs/screenshots/03-wallet.png)

The Solana Action / Blink a wallet can unfurl, for BONK. The share links are on the left and the preview card is on the right.

![Blink share page with the share links on the left and a BONK preview card on the right](docs/screenshots/04-blink.png)

These were captured from the running app on 11 December 2026 with a CoinGecko Analyst key configured on the server, so the pages show "CoinGecko Analyst/Pro API" as the source. The key itself is not in any image. Live pool lists and readings change over time.

## Run it

You do not need a CoinGecko key for the basic demo. Node.js 20 or newer.

```bash
cd tailcheck
cp .env.example .env
npm install
npm run dev
```

Open http://localhost:3000.

Production mode:

```bash
npm run build
npm start
```

`npm test` runs the reading rules against fixed inputs, so a quiet token is not marked Avoid and a missing number is not invented. It also tests the wallet holdings route, including bad request bodies and invalid addresses.

There is no hosted demo URL in this submission. The steps above are the whole path. The public API is enough to check a mint, browse pools, scan a pasted wallet, and open the Blink.

## Environment

`.env.example` ships with `COINGECKO_API_KEY` empty. Do not commit a real key.

| Variable | Role |
| --- | --- |
| `COINGECKO_API_KEY` | Empty: public CoinGecko and GeckoTerminal. Set: Tailcheck calls `https://pro-api.coingecko.com` with `x-cg-pro-api-key`. If that host rejects the key, it retries once as a Demo key on `https://api.coingecko.com` and says so in the UI. |
| `SOLANA_RPC_URL` | Server RPC for reading wallet token accounts. Defaults to the public mainnet endpoint. |
| `SOLANA_DEVNET_RPC_URL` | Used only to build the optional devnet memo. |
| `NEXT_PUBLIC_SOLANA_CLUSTER` | `mainnet-beta` (default) or `devnet` for the wallet connection. There is no cluster switch on the page. |
| `NEXT_PUBLIC_SOLANA_RPC_URL` | Browser RPC for the connected wallet. |
| `NEXT_PUBLIC_APP_URL` | Optional. Blink links use the request host when this is unset. |

The key is read only on the server. It is not prefixed with `NEXT_PUBLIC_` and it is not sent to the browser.

## How CoinGecko API is used

All CoinGecko calls go through server routes (`/api/discover`, `/api/report/[mint]`, `/api/actions/check`). The browser never sees the key.

With no key, onchain reads use the keyless GeckoTerminal base URL `https://api.geckoterminal.com/api/v2`, which CoinGecko documents as the public onchain API. SOL's dollar price uses `https://api.coingecko.com/api/v3/simple/price`. With a Pro or Analyst key, the same paths are called under `https://pro-api.coingecko.com/api/v3/onchain`.

| What you see | Endpoint |
| --- | --- |
| Trending Solana pools | `GET /networks/solana/trending_pools` |
| Newest Solana pools | `GET /networks/solana/new_pools` (public). With a paid key, Tailcheck tries `GET /pools/megafilter?networks=solana&sort=pool_created_at_desc` first. |
| Name, symbol, mint authority, freeze authority, honeypot flag, holder distribution, developer holding, GeckoTerminal score | `GET /networks/solana/tokens/{mint}/info` |
| Liquidity, pool age, price, buy and sell counts | `GET /networks/solana/tokens/{mint}/pools` |
| Recent tape | `GET /networks/solana/pools/{pool}/trades` |
| Top holder wallets | `GET /networks/solana/tokens/{mint}/top_holders` when the key is on the Pro host |
| SOL price | `GET /simple/price?ids=solana&vs_currencies=usd` |

The verdict is Tailcheck's reading of those numbers. It is not a CoinGecko score. The GeckoTerminal score is shown on its own and labeled that way. If a call fails, the page says so and leaves the figure blank. Thresholds are listed on the report under "How this reading is made".

### What needs an Analyst key

The public API already covers a full check. These two are richer and are skipped, with a note on the page, until `COINGECKO_API_KEY` is accepted by the Pro host:

- **Pools Megafilter**, for filtered discovery (age, liquidity, network) instead of the plain new-pools feed.
- **Top token holders**, the wallet-by-wallet list. Without it, concentration still comes from `holders.distribution_percentage` on token info.

The public endpoints are also heavily rate limited (on the order of a few calls a minute per IP). A key raises that limit. A limit error is shown as a limit error.

## How Solana is used

- **Wallet Adapter** on the wallet page: Phantom, Solflare, Trust, and Coinbase. Mainnet is the default. The cluster comes from `NEXT_PUBLIC_SOLANA_CLUSTER`; there is no switch on the page. Market data stays on Solana mainnet, because that is what CoinGecko indexes. Devnet mints will not have markets, and the page says so.
- **Holdings scan** without taking custody of a key. The server calls `getBalance` and `getParsedTokenAccountsByOwner` for the Token and Token-2022 programs, then runs the same CoinGecko check. You can paste any public address if you do not have a browser wallet. "Load example wallet" uses `PnLgG6aFD44ABbwHVwzezd533zb3gbTTU86EELNua2Q`, an address that appeared in a public CoinGecko trade. Nothing is signed.
- **Solana Action / Blink.** `GET /api/actions/check/{mint}` returns an Action card whose text is the live reading. `actions.json` maps `/check/*` to that route. Buttons:
  - **Open the full report** is an `external-link` action. No signature.
  - **Stamp a devnet memo** returns a devnet transaction whose only instruction is a memo of the reading and the mint. It does not swap or send tokens. The signer pays a devnet fee. The response sets `X-Blockchain-Ids` to Solana devnet because that transaction is devnet. The words in the card are mainnet CoinGecko data.
- Share a wallet-ready link as `https://dial.to/?action=` plus the encoded action URL. Copy buttons are on `/blink`.

Tailcheck does not hold private keys, does not custody tokens, and does not submit mainnet swaps.

## Attribution

Market data views show the official CoinGecko and GeckoTerminal lockups from CoinGecko's brand kit, with the words "Data provided by CoinGecko" and "On-chain data provided by GeckoTerminal", linking to [coingecko.com](https://www.coingecko.com/?utm_source=tailcheck&utm_medium=referral) and [geckoterminal.com](https://www.geckoterminal.com/?utm_source=tailcheck&utm_medium=referral). Each figure also names the endpoint and links to the token or pool.

## Three-minute demo

Record the local app. With `npm run dev` it is usually at http://localhost:3000; if that port is busy, Next.js prints the port it picked. It works with no API key. With a key, the source line reads "CoinGecko Analyst/Pro API" instead of the public API.

1. **Home (about 30 seconds).** Point at the mint box under **Check a Solana token**. Show the two lists side by side: **Moving on Solana** and **Just created**. Mention that both lists are live CoinGecko calls, and that busy is not the same as safe. Without an Analyst key, a note says newest pools use the public new-pools feed and Megafilter needs an Analyst plan.
2. **A new token (about 70 seconds).** Click a pool name under **Just created**. Read the verdict word at the top and its one-line reason. Go through the **Checks** list: lookalike symbol, mint authority, freeze authority, honeypot flag, pool cash, pool age, holders, sells, price. Click one item to show its details on the right, and click one CoinGecko or GeckoTerminal source link there so the number is traceable. Open **How this reading is made** for two seconds.
3. **A known mint (about 20 seconds).** Go back and click **BONK** next to "Try a known mint". The reading should be quieter. Say that the verdict is our reading of their numbers, not their GeckoTerminal score, which is labeled separately.
4. **Wallet (about 40 seconds).** Open **Wallet**. If a browser wallet is installed, connect it and click **Scan connected wallet**. Otherwise click **Load example wallet**. Point at the long-tail rows at the top of the table, one of them with a Clear, Caution, or Avoid reading, then at USDC and the other widely traded rows below. Mention that the wallet cluster comes from `NEXT_PUBLIC_SOLANA_CLUSTER` and there is no switch on the page.
5. **Blink (about 30 seconds).** Open **Blink**, click **Use BONK**, and show the preview card on the right, as a wallet would render it. Click **Copy card link**. Read the line that the memo is a devnet note and does not swap.

## Track

Built for the CoinGecko × Superteam Earn Long Tail hackathon, Consumer Apps track. Onchain network id: `solana`.
