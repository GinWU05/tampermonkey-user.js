# Share Tweet Copy Contributing Guide

Hi! Thank you for contributing.

Repository-wide rules (header template, versioning, `npm test`, publishing) live in the root [CONTRIBUTING.md](../CONTRIBUTING.md). This file only covers what is specific to this script.

## Pull Request
1. fork this repository.
2. git clone your fork repository.
3. open the repository with your IDE.
4. change the code your want, then commit, push, and open the PR request.

## Developing Guidelines
- `script.user.js`, the tampermonkey script, for every users, publish to greasyfork.
- `dev.user.js`, the debug script, for developer to debug, don't need publish.

When we is developing this tampermonkey script, don't care about script store(greasyfork), this's published online.
And We don't use the online script. I wish use the local script.

**If you have been install this tampermonkey script, disable that. Don't use the online script and local script in the same time.**

### Prerequisite: install Tampermonkey and enable the MV3 switches (one-time)

A fresh Chrome has no userscript manager, and modern Chrome (MV3) needs two per-extension switches. Miss them and the script fails **silently** — the page loads, no 📋 icon appears, and there is no error.

1. **Install Tampermonkey.** For Chrome, install **篡改猴测试版 / Tampermonkey BETA** from the Chrome Web Store: <https://chromewebstore.google.com/detail/tampermonkey-beta/gcalenpjmijncebpfijmoaglllgpjagf> (extension id `gcalenpjmijncebpfijmoaglllgpjagf`). Install it **from the Web Store** — do **not** rely on an unpacked / automation-loaded copy, which is session-only (it disappears after a Chrome restart) and loses the switches below.
2. **Allow User Scripts (MV3 requirement).** Open `chrome://extensions/?id=gcalenpjmijncebpfijmoaglllgpjagf` → **详情 / Details** → turn on **允许用户脚本 / Allow User Scripts**. Chrome hides the `userScripts` API from MV3 extensions until this is on, so Tampermonkey shows a “请启用「允许用户脚本」扩展设置” warning and injects **nothing**. This is **separate from** 「允许访问文件网址」 in step 1 below — don’t confuse them.
3. **Site access.** On the same Details page → **网站访问权限 / Site access** → **在所有网站上 / On all sites**. Without it Tampermonkey cannot write into x.com pages.
4. Give it a moment, then reload the extension (or restart Chrome) and confirm the dashboard warning is gone. Quick self-check in the extension console: `typeof chrome.userScripts` must **not** be `"undefined"`.

> The old assumption “install Tampermonkey and it just works” no longer holds on Chrome 120+. If in doubt, check the two switches first — it is the most common reason the icon never shows.

1. **Enable file URL access (one-time)**: in Chrome open `chrome://extensions`, find Tampermonkey → **详情 (Details)** → turn on **允许访问文件网址 / Allow access to file URLs**. (Direct link on this machine: `chrome://extensions/?id=gcalenpjmijncebpfijmoaglllgpjagf`.) Without this toggle Chrome will not let Tampermonkey read a `file://` script: opening `file:///…/dev.user.js` just shows the raw `.js` text instead of the Tampermonkey install page. **The change only takes effect after Chrome is restarted** (the toggle itself says 「对此设置的更改将在 Chrome 重启后生效」), so restart Chrome once after enabling it.
2. **Start the local server**: from the repo root run `sh dev.sh`. It serves the repo at `http://localhost:3000`. (If `npx serve` fails with `EPERM ... ~/.npm/_cacache` — an npm cache owned by another user — run `NPM_CONFIG_CACHE=/tmp/npm-cache sh dev.sh` instead; see Troubleshooting.)
   - **Port 3000 already in use?** Keep tracked `dev.sh` and `dev.user.js` untouched and use `.env.local`:
     1. Add `DEV_PORT=6060` to `.env.local` in the repo root (avoid Chrome unsafe ports like `6000`).
     2. Run `sh dev.sh` — it auto-generates gitignored `share-tweet-copy/dev.local.user.js` pointing at `http://localhost:6060/share-tweet-copy/script.user.js`.
     3. Import `share-tweet-copy/dev.local.user.js` into Tampermonkey instead of `dev.user.js` (`git status` stays clean and `npm test` stays green).
3. **Import the dev script**: with file URL access on, import the local `dev.user.js` (or `dev.local.user.js` if using a custom `DEV_PORT`) into Tampermonkey (open the `file://` path in Chrome or drag the file onto the Tampermonkey dashboard). Tampermonkey shows an install page — click the **安装 / Install** button. Do **not** click "安装到浏览器 / Install to browser": that only opens the source with `#bypass=true` and does not install anything. After installing, disable the published "推文复制分享 / Share Tweet Copy" script in Tampermonkey so only one copy runs (see the note above). The loader's `@require` points at `http://localhost:3000/share-tweet-copy/script.user.js`, so every page reload pulls your current `script.user.js`. No special permission is needed for the `http://localhost:3000` require itself — the file URL toggle is only for reading the local loader during import (see [FAQ Q204](https://www.tampermonkey.net/faq.php#Q204)).
4. **Tweak the dev environment**: `dev.user.js` sets `ENV_MODE` to `"DEV"` and leaves `ENV_USER_TEMPLATE` empty (`""`) by default so `script.user.js` uses its built-in default template (including `{{reply}}` / `{{quote}}`). To test a custom template override, uncomment `USER_TEMPLATE` in `dev.user.js` (or `dev.local.user.js`) and pass it to `GM_setValue("ENV_USER_TEMPLATE", USER_TEMPLATE)`. Remember that a `@require`d script runs **before** the loader body, so after changing `ENV_USER_TEMPLATE`, reload the page twice for the new value to take effect.
5. **check is working**: browse the match link, use devtool's control panel to debug the script.
6. **happy coding**: ...

## Choosing the `@require` line (only one may be active)

`dev.user.js` ships three `@require` lines. **Exactly one** may be uncommented at a time:

- Header (active by default): `// @require http://localhost:3000/share-tweet-copy/script.user.js` — use this while `sh dev.sh` is running.
- Body, commented: `// @require file:///Users/wu/Documents/code/tampermonkey-user.js/share-tweet-copy/script.user.js` — for loading straight from disk without the local server (needs 「允许访问文件网址」 above).
- Body, commented: `// @require https://update.greasyfork.org/scripts/482936/script.user.js` — points at the published build, for spot checks only.

To switch source, comment out the header line and uncomment **one** alternative (or vice-versa). When you install `dev.user.js` by pasting its content into the Tampermonkey editor, make sure the chosen `@require` line is uncommented; if all three are commented the loader runs but injects no main script, so no copy icon appears.

## Optional: agent automation testing (Chrome DevTools CLI)

For automated end-to-end checks an agent can drive the already-running Chrome instead of clicking by hand. Install once:

```sh
npm i -g chrome-devtools-mcp            # provides the `chrome-devtools` CLI (official Chrome DevTools team)
```

If that global install fails with `EPERM` on `~/.npm`, use a writable prefix (see Troubleshooting). Note the CLI **cannot navigate to `chrome://` URLs**, so the Tampermonkey switches in the Prerequisite section must still be toggled by hand.

The Chrome instance must be started with a debugging port (`--remote-debugging-port=9222`). Then bind the CLI to it and drive the page:

```sh
chrome-devtools start --browserUrl http://127.0.0.1:9222
chrome-devtools list_pages
chrome-devtools evaluate_script '() => document.querySelectorAll(".copy-tweet-button").length' --pageId 1
```

Useful commands: `take_snapshot <pageId>` (accessibility tree with element uids), `click <pageId> <uid>`, `evaluate_script`, `list_console_messages`, `navigate_page`. The matching agent skills ship in the package (`skills/chrome-devtools` for MCP, `skills/chrome-devtools-cli` for the CLI); copy them into `~/.agents/skills/` if your agent needs to load them by name. This section is optional — manual devtools works the same.

## Troubleshooting / gotchas

- **No 📋 icon at all on x.com** — almost always one of: Tampermonkey not enabled, 「允许用户脚本」off (see Prerequisite), site access not “On all sites”, or the dev loader installed with no `@require` line active. Check `typeof chrome.userScripts` in the extension console and the “请启用「允许用户脚本」” warning on the Tampermonkey dashboard.
- **`sh dev.sh` dies with `EPERM open ... ~/.npm/_cacache`** — the npm cache is owned by another user (common when npm was once run with `sudo`). Don’t `chown` system-wide just for this; run `NPM_CONFIG_CACHE=/tmp/npm-cache sh dev.sh`.
- **Global `npm i -g` for the DevTools CLI also fails with `EPERM`** — install to a writable prefix instead: `npm i -g chrome-devtools-mcp --cache /tmp/npm-cache --prefix ~/.local` (keep `~/.local/bin` on `PATH`).
- **Editing `dev.user.js` has no visible effect** — see the two caveats in step 4 (`@require` ordering + the dev template lacks `{{reply}}/{{quote}}`).
- **Copy works when logged in but the icon is broken when logged out** — the logged-out page is a different, server-rendered DOM; that is a bug to fix in `script.user.js`, not a setup problem.

## Advanced

[Rapid development](https://www.tampermonkey.net/index.php?browser=chrome&locale=en#rapid-development): Use Tampermonkey Editors extension to edit the script at vscode.dev.

```
Requirements:
At the moment Tampermonkey BETA 4.19.6176+ is required (the stable version will follow)
```