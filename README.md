# ScreenClean — Browser-Based CSV & Financial Screener Cleaner

A zero-backend, 100% client-side web app for cleaning, normalizing, deduplicating, filtering, and validating **Finviz**, **Messari**, and messy generic CSV/TSV exports directly in the browser.

## Why It Exists
Traders, crypto/equity researchers, and solo operators waste hours fixing broken CSV exports before importing them into Excel, Google Sheets, or tracking databases:
- UTF-8 BOMs and semicolon/tab delimiters
- Quoted commas inside company names and volume strings
- Compact suffixes (`3.42T`, `215.4B`, `980.5M`) and `%` / `$` formatting
- Duplicate tickers, `N/A` / `-` null markers, and malformed rows

ScreenClean processes everything locally in browser memory — no files ever leave your computer.

## Features
- **Finviz & Messari Auto-Detection**: Maps common ticker, price, change %, volume, and market cap aliases into one canonical tracking schema (`source, snapshot_at, asset_type, symbol, name, price, currency, change_pct, volume, market_cap, source_row`) while preserving unrecognized columns as `extra_*`.
- **Generic CSV Mode**: Cleans arbitrary tables with snake_case header normalization, whitespace trimming, null-marker normalization, empty-row removal, deduplication, and column filtering.
- **Deterministic Validation Report**: Flags ambiguous alias collisions, malformed row widths, missing symbols, invalid numerics, and duplicate tickers — with optional row quarantine and JSON audit export.
- **Zero Dependencies**: Pure HTML, CSS, and vanilla JavaScript (`engine.js` works identically in browser and Node.js).

## Local Usage & Testing
```bash
node --test engine.test.js
```
Open `index.html` directly in any browser, or serve locally:
```bash
python -m http.server 8080
```

## Pro CLI & Done-For-You Cleanup
- **Pro Batch CLI + Watchlist Templates ($19 CAD)**: Automate folders of daily screener exports via [GitHub Sponsors](https://github.com/sponsors/Kingomnigod).
- **Done-For-You Same-Day Cleanup ($49 CAD flat)**: Open an issue with a 10-row sample for a free proof pass.
