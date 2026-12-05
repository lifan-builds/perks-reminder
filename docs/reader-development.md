# Amex & Chase Reader Local Development

Builds isolated development artifacts without modifying store release packages (`release/`) or launching a browser (`webExt.disabled: true`).

## Chrome extension (WXT)

```sh
npm ci --prefix extension/development --ignore-scripts --no-audit --no-fund
npm run prepare:reader-dev
npm run dev:reader-chrome
```

- Output: `build/reader-development/wxt/chrome-mv3-dev` on strict port `127.0.0.1:8731`.
- The dev manifest adds `tabs`/`scripting` and loopback reload permissions — never ship this directory to the Chrome Web Store.

## Tampermonkey local-file edition (Amex)

```sh
npm run dev:reader-tampermonkey
```

- Loader: `build/reader-development/tampermonkey/reader-dev.user.js` (requires Tampermonkey local-file access; separate `@name`/`@namespace` preserves release GM storage).
- Enable only one reader edition at a time and refresh the Amex/Chase tab after rebuilding (`prepare:reader-dev` restages popup/icon assets).
