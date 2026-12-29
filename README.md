# Windows Dashboard (Intune)

A read-only, fully static web app that shows the Windows devices of the signed-in admin's Microsoft Intune tenant: patch level, installed cumulative updates, risk and security alerts. The user interface is German.

- **Live site:** <https://d8fj1guuctpctvr4vlcg.github.io/windows-dashboard/>
- **Demo without a tenant:** <https://d8fj1guuctpctvr4vlcg.github.io/windows-dashboard/?demo=1> (synthetic data, permanently labelled)

There is no backend. The browser talks directly to Microsoft Entra ID and Microsoft Graph. The app sends only `GET` requests to Graph.

## Setup

### 1. App registration (Microsoft Entra admin center)

| Setting | Value |
|---|---|
| Supported account types | Accounts in any organizational directory (multi-tenant) |
| Platform | **Single-page application** (not "Web") |
| Redirect URI, GitHub Pages | `https://d8fj1guuctpctvr4vlcg.github.io/windows-dashboard/` |
| Redirect URI, local development | `http://localhost:5173/windows-dashboard/` |
| Client secret, certificate | none |
| Implicit grant | both options off |
| API permissions (Microsoft Graph, delegated) | see [Permissions](#permissions) |

The trailing slash is part of the redirect URI. Sign-in, sign-out and admin consent all return to this URI.

### 2. Repository variable

The client ID is a public identifier. It is visible in the deployed site, but it is not stored in the source code.

1. Open **Settings → Secrets and variables → Actions → Variables**.
2. Choose **New repository variable**, name `ENTRA_CLIENT_ID`, value: the application (client) ID.
3. Run the workflow **Test and deploy** again (**Actions → Test and deploy → Run workflow**).

Without the variable, the site shows a configuration error. The demo keeps working.

### 3. Local development

Requires Node.js 22.12 or later.

```sh
npm ci
cp .env.example .env.local   # then insert the client ID
npm run dev                  # http://localhost:5173/windows-dashboard/
```

| Command | Purpose |
|---|---|
| `npm run check` | Lint, type check and unit tests in parallel |
| `npm run test:e2e` | Playwright tests in Chrome, Edge and Firefox against the production build |
| `npm run releases:update` | Regenerate the Windows release data |
| `npm run build` | Production build in `dist` |

The end-to-end tests use the installed Chrome and Edge, and Playwright's own Firefox build (`npx playwright install firefox`).

## Permissions

All permissions are delegated Microsoft Graph permissions and allow reading only.

| Permission | Reason | Admin consent | Required role of the user |
|---|---|---|---|
| `User.Read` | Sign-in and tenant name | no | none |
| `DeviceManagementManagedDevices.Read.All` | Windows devices, build, compliance, Intune threat state | yes | Intune role that can read managed devices, e.g. *Read Only Operator* |
| `User.Read.All` (optional) | `companyName` of the primary users | yes | Permission to read user profiles |
| `SecurityAlert.Read.All` (optional) | Security alerts | yes | *Security Reader*, *Global Reader*, *Security Operator* or *Security Administrator* |

Sign-in requests the core permissions only. The optional ones are requested from the affected widget or on the page **Berechtigungen**. A tenant administrator can also grant consent there for everybody. If an optional permission is missing, the rest of the app keeps working.

`Machine.Read` (WindowsDefenderATP) is deliberately not requested, see [Risk](#risk).

## Data sources

| Content | Source | Licence | Fallback |
|---|---|---|---|
| Devices, compliance | Graph v1.0 `GET /deviceManagement/managedDevices` | Intune | Error state with the cause |
| Edition | Graph **beta** `GET /deviceManagement/managedDevices?$select=id,skuNumber` | Intune | Edition "unknown" |
| Company | Graph v1.0 `GET /users?$select=id,companyName` | Entra ID | Intune device category, then "Unbekannt" |
| Tenant name | Graph v1.0 `GET /organization` | – | Tenant ID only |
| Alerts (last 180 days, at most 5,000) | Graph v1.0 `GET /security/alerts_v2` | A Microsoft Defender product | State in the widget |
| Risk | `partnerReportedThreatState` of the managed device | Defender for Endpoint or another Mobile Threat Defense partner connected to Intune | "Nicht gemeldet" |
| Windows releases | [Windows 11](https://learn.microsoft.com/windows/release-health/windows11-release-information) and [Windows 10](https://learn.microsoft.com/windows/release-health/release-information) release information | – | Last generated file, with its date |
| Trend | Aggregated daily snapshots in IndexedDB | – | Empty state |

### Patch level

The release pages send no CORS headers, so the browser cannot read them. The workflow generates `data/windows-releases.json` every day; the date appears in the footer and is marked as outdated after seven days. If the refresh fails, the workflow warns and deploys the committed file.

- The target is the latest security (B) or out-of-band release of the feature version. Optional previews (C/D) are not required.
- The level compares the **months** of the installed and the latest release. A device in the current month counts as current even if a newer out-of-band revision exists; its detail view points this out. On Patch Tuesday, all devices become "one month behind" until they update.
- Hotpatch builds are taken from Microsoft's hotpatch calendar.
- "Unsupported" depends on the edition: for example, Home/Pro and Enterprise lose support at different times. v1.0 does not expose the edition, hence the isolated beta call in [`src/graph/beta.ts`](src/graph/beta.ts). If the edition is unknown, a version only counts as unsupported once it is unsupported for all editions.
- Extended Security Updates (ESU) enrolment is not visible in Intune. Such devices stay "unsupported", with a note if their patch level suggests ESU.
- Revisions missing from the release data are "unknown" and never guessed.

The KB number is **derived** from build and revision. Intune offers no complete inventory of installed updates.

### Risk

The Defender for Endpoint API (`https://api.security.microsoft.com/api/machines`) cannot be called from a browser: it answers the CORS preflight request with `401` and without CORS headers (checked on 2026-12-29). A proxy would contradict the static design. The app therefore shows the threat state that Intune receives from the connected partner and labels this source. It never presents it as the Defender risk score.

### Company

Intune has no company field. [`src/domain/company.ts`](src/domain/company.ts) uses the primary user's `companyName`, then the Intune device category, then "Unbekannt". The detail view names the source.

### Trend

No suitable historical Microsoft source was found for this permission set. History starts at the first use in the current browser, and a value exists only for days on which the dashboard was opened. A snapshot contains device counts per company, version, build, manufacturer and patch level, separated by tenant and kept for at most 400 days. It contains no device or user names. **Verlauf löschen** removes it.

## Architecture

```
scripts/      build version, release data generator, CSP
src/auth/     MSAL redirect flow, admin consent, scopes, error classification
src/graph/    GET-only client (paging, 429, retries, cancellation), endpoints, beta call
src/domain/   pure logic: builds, patch level, company, risk, alerts, filters, CSV
src/data/     data source interface, dashboard state, IndexedDB history
src/demo/     synthetic data source
src/ui/       Preact components
tests/        unit tests (Vitest) and end-to-end tests (Playwright)
```

- **Preact** as UI framework: component model and hooks at a few kilobytes. The app needs no router or state library.
- **No chart library:** the app needs bars and one line chart. Small HTML/SVG components are accessible, follow the theme and work with the strict CSP without inline styles in the markup.
- **MSAL** (`@azure/msal-browser`) is loaded only when a sign-in is possible, not in demo mode.
- **View and filters are in the URL fragment** (`#/devices?company=…`). Deep links and reloads work on GitHub Pages without a fallback page, and filter values such as company names are never sent to the web server.
- Every source loads and fails independently. Older data stays visible while a refresh runs or after it failed.

### Security

- Tokens are kept in `sessionStorage`. Redirects start only after a click, so a failing sign-in cannot loop.
- The Content Security Policy is a meta tag, because GitHub Pages cannot send custom headers. It allows scripts and styles from the own origin only, and connections to Entra ID and Graph.
- API data is rendered as text only. The CSV export neutralizes spreadsheet formulas. Links to alerts are limited to Microsoft hosts.
- The Graph client offers no method other than `GET` and refuses paging links to other hosts.

## Versioning

The build version has the format `YYYY.MM.DD.Commit`, where `Commit` is the number of commits including the new one. [`VERSION`](VERSION) is the single source of truth. The pre-commit hook runs all checks and updates the file; `npm ci` activates the hook. The workflow rejects a push whose version does not match, and the footer shows the version. Do not use `git commit --amend`: it would count the commit twice.

## Test status

- **Automated, on every push:** unit tests, and end-to-end tests in Chrome, Edge and Firefox against the production build. Microsoft Entra ID and Graph are simulated at the network level with synthetic data; the app and MSAL run unmodified.
- **Manual, 2026-12-29:** a tenant administrator confirmed the sign-in on the live site with a real account.
- **Simulated only:** declined consent, Conditional Access, missing roles, expired sessions and throttling.

## Known limitations

- The Defender risk score is not available, see [Risk](#risk).
- `frame-ancestors` is not possible in a CSP meta tag. GitHub Pages therefore offers no protection against embedding the site in a frame.
- When a filter is active, alerts without a matching Intune device are hidden.
- An alert is linked by Entra device ID, otherwise by host name if exactly one device has that name.
- GitHub disables scheduled workflows in public repositories after 60 days without repository activity. The footer then marks the release data as outdated; re-enable the workflow on the **Actions** page.
- Only the global Microsoft cloud is supported, not national clouds.

## Licence

Public domain, see [LICENSE](LICENSE).
