# Credit Card Rewards Offer Companion

An unofficial Manifest V3 Chrome extension that activates new offers across Chase and American Express accounts, keeps a local offer catalog, and highlights matching offers while you browse. It is not affiliated with either issuer.

Current extension version: **0.9.2**. Chrome **145 or newer** is required.

## Install locally

1. Download the repository from [GitHub](https://github.com/trevorgehman/chrome-extension-credit-card-rewards) using **Code → Download ZIP**, then unzip it.
2. Open `chrome://extensions` in Chrome and enable **Developer mode**.
3. Click **Load unpacked** and select the unzipped `extension` folder—the folder containing `manifest.json`.
4. Pin **Offer Companion** from Chrome's Extensions menu.
5. Open the extension, choose **Start Chase** or **Start Amex**, and sign in when prompted.

Keep the extension folder in a permanent location. To update a local install, replace that folder with the newest one and click **Reload** on the extension card. Stop an active run and refresh the issuer tab before using an updated build.

The extension operates in the tab containing its panel. It does not create a second tab. Closing the panel does not stop a run; reopen it to view progress or click **Stop**.

## What it does

- Activates unadded Chase and American Express offers across every enabled account entry exposed by the issuer's account selector.
- Uses **Quick** mode by default to focus on offers that are not already added. **Full** mode rebuilds offer details for every visible offer.
- Stores offer metadata, card associations, terms, expiration data, and merchant domains locally in Chrome.
- Shows saved offers in a searchable, sortable table and highlights matching merchant domains in the toolbar.
- Keeps offers until they expire or the user chooses **Tools → Clear All Data**. Clearing data does not undo bank-side enrollments.
- Requires an explicit user click to start. It does not run on a schedule or use direct bank APIs.

## Build, test, and package

There is no compile step and no third-party dependency install. Node.js 18 or newer is sufficient.

From the project root:

```sh
npm test
npm run check
```

`npm test` runs the automated synthetic tests. `npm run check` validates JavaScript syntax. Optional popup verification, when Playwright and a browser are available:

```sh
node scripts/check-popup.cjs
```

To rebuild the bundled icons:

```sh
python3 scripts/build-icons.py
```

### Create a Chrome Web Store ZIP

The Web Store package must contain the extension files at the ZIP root, with `manifest.json` at the top level. Do not upload the repository ZIP or a ZIP containing an extra `extension/` directory.

From the project root:

```sh
VERSION=$(node -p "require('./extension/manifest.json').version")
rm -f "offer-companion-v${VERSION}-store.zip"
(cd extension && zip -qr "../offer-companion-v${VERSION}-store.zip" . -x '*.DS_Store')
unzip -l "offer-companion-v${VERSION}-store.zip" | grep 'manifest.json'
```

The resulting `offer-companion-v${VERSION}-store.zip` is ignored by Git and is ready to upload. The current `v0.9.2` package is also available as a [GitHub release asset](https://github.com/trevorgehman/chrome-extension-credit-card-rewards/releases/tag/v0.9.2).

The repository includes the supplied [1280×800 store screenshot](store-assets/offer-companion-home-1280x800.png) and its original [640×400 JPEG](store-assets/offer-companion-home-640x400.jpeg). Both are valid Chrome Web Store screenshot sizes.

## Publish to the Chrome Web Store

1. Open the [Chrome Developer Dashboard](https://chrome.google.com/webstore/devconsole/) and complete publisher setup, email verification, and two-step verification.
2. Select **Add new item** and upload the Web Store ZIP created above.
3. Complete the Store listing with the extension name, description, category, and `extension/icons/green-128.png` as the large icon.
4. Complete the Privacy tab. Explain that the extension reads offer/account labels on supported issuer pages, stores offer data locally, and does not send it to a remote service.
5. Choose **Unlisted** for a private installation link or **Private** to limit installation to specified testers.
6. Submit the item for review. After approval, Chrome provides an **Add to Chrome** link.

Chrome requires an accurate privacy policy and dashboard link for products that handle user data. Use the [privacy policy](PRIVACY.md) in this repository: `https://github.com/trevorgehman/chrome-extension-credit-card-rewards/blob/main/PRIVACY.md`. Review the [Chrome Web Store publishing guide](https://developer.chrome.com/docs/webstore/publish), [distribution options](https://developer.chrome.com/docs/webstore/cws-dashboard-distribution), and [user-data policy](https://developer.chrome.com/docs/webstore/program-policies/policies) before submitting.

For a new Web Store update, increment `version` in `extension/manifest.json`, create a fresh package, upload it, and submit the update. Chrome will not accept a package with the same version as an existing published item.

## Privacy and permissions

See the full [privacy policy](PRIVACY.md).

The extension does not read passwords, cookies, tokens, balances, or transaction history. It has no analytics, remote scripts, direct bank API calls, or external data service. Saved offers and run state remain in Chrome storage unless the user copies a debug log or otherwise exports data.

Permissions are limited to the current features:

- `storage`: save local offers, cards, run state, and diagnostics.
- `scripting`: inject the packaged runner after the user starts a run.
- `tabs`: detect the current hostname for local offer matching and tab-specific state.
- `sidePanel`: display the extension interface in the active tab.
- `https://secure.chase.com/*`: operate on Chase Offers pages.
- `https://global.americanexpress.com/*` and `https://www.americanexpress.com/*`: operate on American Express Offers pages.

Use **Tools → Clear All Data** to stop the run and remove local offers, cards, logs, links, and diagnostics. This does not remove offers already activated inside Chase or American Express.

## Troubleshooting

- If the extension does not open, visit `chrome://extensions`, click **Reload**, and inspect the extension's **Errors** section. The relevant console is the extension service worker, not the bank page console.
- If a run pauses after a page reload, sign in again if needed and press **Start** to rescan.
- Keep the issuer tab open and avoid interacting with it while a run is active.
- If coverage is incomplete or a page layout has changed, stop the run and use **Copy Debug Log** from the Home or Tools tab.

## Project structure

- `extension/manifest.json`: Manifest V3 permissions, host access, and version.
- `extension/background.js`: service worker, navigation, session state, and runner coordination.
- `extension/runner.js`: Chase page interaction loop.
- `extension/amex-runner.js`: American Express page interaction loop.
- `extension/popup.*`: side-panel interface and progress display.
- `extension/catalog.js` and `extension/amex-catalog.js`: local offer catalog storage.
- `tests/`: synthetic tests; no captured banking HTML or real account data.

## Repository

[trevorgehman/chrome-extension-credit-card-rewards](https://github.com/trevorgehman/chrome-extension-credit-card-rewards)
