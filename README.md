# Intune Dashboard

A read-only, fully static web app that shows the devices of the signed-in admin's Microsoft Intune tenant. For Windows devices, it covers patch level, update risk, trend, companies, installed cumulative updates, BIOS versions of Lenovo devices, installed apps and security alerts. For macOS, iOS/iPadOS and Android, it covers management, ownership, compliance, version and last check-in. For Macs, iPhones and iPads, it also shows the product name and rates whether the version is up to date. The user interface is available in German and English and follows the language of the browser, see [Languages](#languages).

- **Live site:** <https://d8fj1guuctpctvr4vlcg.github.io/intune-dashboard/>
- **Demo without a tenant:** <https://d8fj1guuctpctvr4vlcg.github.io/intune-dashboard/?demo=1> (synthetic data, permanently labelled)

There is no backend. The browser talks directly to Microsoft Entra ID and Microsoft Graph. The app sends only `GET` requests to Graph.

## Features

The page **Overview** shows everything about updates in one place. **Updates** lists derived KBs and builds, **BIOS** compares the BIOS versions of Lenovo devices with Lenovo's catalogs, **Apps** lists the installed apps with their versions. These four views only cover Windows. **macOS**, **iOS/iPadOS** and **Android** show the [devices of the other platforms](#macos-iosipados-and-android). **Security** shows Microsoft security alerts and the Intune threat state, and **Permissions** manages optional permissions. This document uses the English names of the user interface; the [glossary](#glossary) lists the German ones.

- **Key figures:** share of up-to-date devices, devices one, two, and three or more months behind, devices without a sync for 14 days, Windows 10, unsupported versions, critical update risk.
- **Charts:** patch level, update risk, trend with a 90 % target, Windows versions, patch months, companies. Every chart has a table view, except the two bars, whose legends already contain all values.
- **Cross-filtering:** a click on a tile, bar, chart or update alert filters the page. Each element ignores its own filter, so its other values stay visible and selectable.
- **Update alerts:** rules of this app, for example active devices that are three or more months behind. They are separate from Microsoft security alerts.
- **Device table and details:** sorting, paging, highlighted search hits; reasons for the update risk, installed and latest KB, end of support, hardware, link to the Intune admin center.
- **BIOS overview:** status, new releases, latest version per model and a device table with its own filters, see [Lenovo BIOS](#lenovo-bios).
- **Installed apps:** apps with all detected versions, devices of a version, apps of a device, for the entire tenant or for selected devices, see [Installed apps](#installed-apps).
- **Version status of Macs, iPhones and iPads:** up to date, outdated or probably without security updates, days behind, and the reason in the details, see [Version status](#version-status-of-macs-iphones-and-ipads).
- **Product names of Macs, iPhones and iPads:** the identifier such as `Mac15,3` with its marketing name, the models that are still without a match, and what the match is based on, see [Product names](#product-names).
- **Version catalog:** all Windows versions with their latest build, KB and end-of-support dates, and all major versions of macOS, iOS and iPadOS with their last security update.
- **Export** of the current view as Excel or CSV, created in the browser in the active language. CSV is available with commas and with semicolons; the format that fits the regional format comes first. Dates are always exported as ISO values.
- **Sharing:** the link contains view, filters, search and sorting, but not the language. Recipients see the data of their own tenant with their own permissions.

### Search

Words are combined with AND, case does not matter. `/` or Ctrl+K moves the focus to the search box. German and English field names work in both languages.

| Example | Meaning |
|---|---|
| `contoso 24h2` | Both words, in any field |
| `"Contoso Retail"` | Exact phrase |
| `-win10`, `-company:retail` | Exclude |
| `device:BER` (`name`, `gerät`) | Device name |
| `user:anna` (`upn`, `benutzer`) | User name or UPN |
| `company:contoso` (`firma`) | Company |
| `build:26100.7` (`os`, `version`) | Build or version |
| `sn:5CG` (`serial`, `seriennummer`) | Serial number |
| `kb:5143` | Derived KB |
| `model:notebook` (`manufacturer`, `modell`, `hersteller`) | Manufacturer or model |

The views **macOS**, **iOS/iPadOS** and **Android** support the same syntax and the same fields, except `kb`. `version:18.2` searches the OS version. For Macs, iPhones and iPads, `product:Mac15,3` (`productname`, `produkt`, `produktname`) searches the product name and its marketing name, as far as they are loaded. Words without a field name find them as well. Three more fields are only searched when they are named, because `int` would otherwise find every device that Intune manages:

| Example | Meaning |
|---|---|
| `managed:intune` (`managedby`, `verwaltet`, `verwaltetvon`) | Managed by |
| `ownership:personal` (`owner`, `besitz`) | Ownership |
| `compliance:"not compliant"` (`konformität`) | Compliance |

The view **Apps** has its own search box for name, publisher and version. It supports words, exact phrases and `-`, but no field names.

### Languages

The language is chosen in this order:

1. The choice in the language menu (globe icon in the header and on the sign-in and configuration pages). It is stored as `wd.language` in the `localStorage` of the browser. **Automatic (browser)** removes the value.
2. The first supported language in `navigator.languages`. Only the first part of a language code counts, so `de-AT` is German.
3. English.

Changing the language takes effect at once, without a reload, a new sign-in or a request to Graph. Numbers and dates use the regional format of the browser for the active language, for example `en-GB`, otherwise `de-DE` or `en-US`.

Not translated: names of companies, devices, users and models, alert titles from Microsoft, KB numbers, permission names, error codes, and values of an API that the app does not know.

Microsoft's sign-in and consent pages use the language that Microsoft selects. The parameter `ui_locales` is not documented for `/authorize` and `/adminconsent` of Microsoft Entra ID, so the app does not send it.

**Adding a language:** copy [`src/i18n/en.ts`](src/i18n/en.ts), translate the texts and add the language to `LANGUAGES` in [`src/i18n/languages.ts`](src/i18n/languages.ts). Detection, menu, formats, plural forms and search field names need no further change. A missing key or a wrong parameter fails the type check. The static texts in `index.html` (description and `noscript`) contain every language.

#### Glossary

| German | English |
|---|---|
| Übersicht, Sicherheit, Berechtigungen | Overview, Security, Permissions |
| Patchstand | Patch level |
| Aktuell, 1 Monat zurück | Up to date, 1 month behind |
| Update-Risiko (berechnet) | Update risk (calculated) |
| Update-Hinweise | Update alerts |
| Sicherheitsalarme | Security alerts |
| Bedrohungsstatus | Threat state |
| Letzte Synchronisierung | Last check-in |
| Konform, Nicht konform, Toleranzperiode | Compliant, Not compliant, In grace period |
| Supportende | End of servicing |
| Außerplanmäßig | Out-of-band |
| Hauptbenutzer | Primary user |
| Firma | Company |
| Mandant | Tenant |
| Verlauf | Trend |
| Administratorzustimmung | Admin consent |
| Veraltet, Nicht vergleichbar, Nicht bewertbar | Outdated, Not comparable, Not assessable |
| Schweregrad: Kritisch, Empfohlen, Optional | Severity: Critical, Recommended, Optional |
| Ermittelte Apps (Intune) | Discovered apps (Intune) |
| Installierte Apps | Installed apps |
| Neueste ermittelte Version | Newest detected version |
| Herausgeber | Publisher |
| Installationen | Installations |
| Datenbasis | Data basis |
| Geräteauswahl | Device selection |
| Zwischenstand | Preliminary |
| Nicht angegeben, Nicht ermittelbar | Not specified, Cannot be determined |
| Privates Gerät | Personal device |
| Gemeinsam verwaltetes Gerät | Co-managed device |
| Weitere Plattformen | Other platforms |
| Verwaltet von: Intune, Co-managed, ConfigMgr, MDE | Managed by: Intune, Co-managed, ConfigMgr, MDE |
| Besitz: Unternehmen, Privat, Unbekannt | Ownership: Corporate, Personal, Unknown |
| Konformität | Compliance |
| Betriebssystemversion | OS version |
| Versionsstatus | Version status |
| Aktuell, Neueste Version für dieses Modell | Up to date, Newest version for this model |
| Letztes Update einer älteren Hauptversion | Latest update of an older major version |
| Keine Sicherheitsupdates mehr (geschätzt) | No more security updates (estimated) |
| Vermutlich nicht (geschätzt) | Probably not (estimated) |
| Hauptversion | Major version |
| Letztes Sicherheitsupdate | Last security update |
| Rückstand | Behind for |
| Kompatibilität dieses Modells unbekannt | Compatibility of this model unknown |
| Produktname | Product name |
| Handelsname (aus den Daten von Apple) | Marketing name (from Apple data) |
| Modellzuordnung: Produktname, Modell, Nicht zugeordnet | Model match: Product name, Model, Not matched |
| Vorläufig (solange Produktnamen geladen werden) | Provisional (while product names are loading) |
| Versionskatalog | Version catalog |
| Seriennummer: Nicht verfügbar | Serial number: Not available |
| Benutzerregistrierung (User Enrollment) | User Enrollment |
| Privates Gerät mit Arbeitsprofil | Personally owned device with a work profile |

## Setup

### 1. App registration (Microsoft Entra admin center)

| Setting | Value |
|---|---|
| Supported account types | Accounts in any organizational directory (multi-tenant) |
| Platform | **Single-page application** (not "Web") |
| Redirect URI, GitHub Pages | `https://d8fj1guuctpctvr4vlcg.github.io/intune-dashboard/` |
| Redirect URI, local development | `http://localhost:5173/intune-dashboard/` |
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
npm run dev                  # http://localhost:5173/intune-dashboard/
```

| Command | Purpose |
|---|---|
| `npm run check` | Lint, type check and unit tests in parallel |
| `npm run test:e2e` | Playwright tests in Chrome, Edge and Firefox against the production build |
| `npm run releases:update` | Regenerate the Windows release data |
| `npm run bios:update` | Regenerate the Lenovo BIOS data (first run about four minutes, later runs download changes only) |
| `npm run apple:update` | Regenerate the release data for macOS, iOS and iPadOS |
| `npm run build` | Production build in `dist` |

The end-to-end tests use the installed Chrome and Edge, and Playwright's own Firefox build (`npx playwright install firefox`).

## Permissions

All permissions are delegated Microsoft Graph permissions and allow reading only.

| Permission | Reason | Admin consent | Required role of the user |
|---|---|---|---|
| `User.Read` | Sign-in and tenant name | no | none |
| `DeviceManagementManagedDevices.Read.All` | Devices of all platforms, build, compliance, serial number, ownership, Intune threat state, BIOS version, installed apps | yes | Intune role that can read managed devices, e.g. *Read Only Operator* |
| `User.Read.All` (optional) | `companyName` of the primary users | yes | Permission to read user profiles |
| `SecurityAlert.Read.All` (optional) | Security alerts | yes | *Security Reader*, *Global Reader*, *Security Operator* or *Security Administrator* |

Sign-in requests the core permissions only. The optional ones are requested from the affected widget or on the page **Berechtigungen**. A tenant administrator can also grant consent there for everybody. If an optional permission is missing, the rest of the app keeps working.

`Machine.Read` (WindowsDefenderATP) is deliberately not requested, see [Threat state](#threat-state).

## Data sources

| Content | Source | Licence | Fallback |
|---|---|---|---|
| Devices, compliance, serial number, ownership | Graph v1.0 `GET /deviceManagement/managedDevices` | Intune | Error state with the cause |
| Devices with macOS, iOS/iPadOS and Android | The same endpoint without a filter, see [below](#macos-iosipados-and-android) | Intune | Error state in the view |
| Edition | Graph **beta** `GET /deviceManagement/managedDevices?$select=id,skuNumber` | Intune | Edition "unknown" |
| Company | Graph v1.0 `GET /users?$select=id,companyName` | Entra ID | Intune device category, then "Unbekannt" |
| Tenant name | Graph v1.0 `GET /organization` | – | Tenant ID only |
| Alerts (last 180 days, at most 5,000) | Graph v1.0 `GET /security/alerts_v2` | A Microsoft Defender product | State in the widget |
| Update risk | Calculated in the browser from the values above | – | "–" without release data |
| Threat state | `partnerReportedThreatState` of the managed device | Defender for Endpoint or another Mobile Threat Defense partner connected to Intune | "Nicht gemeldet" |
| Installed BIOS version | Graph **beta** `GET /deviceManagement/managedDevices/{id}?$select=hardwareInformation`, one request per Lenovo device | Intune | Status "Abruf fehlgeschlagen" or "Keine BIOS-Daten in Intune" |
| Product name of Macs, iPhones and iPads | The same request, one per device in the open view, see [Product names](#product-names) | Intune | Devices are rated by their model |
| Latest BIOS versions | Public Lenovo catalogs, see [Lenovo BIOS](#lenovo-bios) | – | Last valid file, with its date |
| Apps of the tenant | Graph v1.0 `GET /deviceManagement/detectedApps` | Intune | Error state in the view |
| Devices of an app version | Graph v1.0 `GET /deviceManagement/detectedApps/{id}/managedDevices` | Intune | Error state in the dialog |
| Apps of a device | Graph **beta** `GET /deviceManagement/managedDevices/{id}/detectedApps` | Intune | Error state for the device |
| Windows releases | [Windows 11](https://learn.microsoft.com/windows/release-health/windows11-release-information) and [Windows 10](https://learn.microsoft.com/windows/release-health/release-information) release information | – | Last generated file, with its date |
| Releases of macOS, iOS and iPadOS | Apple, see [Version status](#version-status-of-macs-iphones-and-ipads) | – | Last valid file, with its date. Without a file, versions are shown but not rated. |
| Trend | Aggregated daily snapshots in IndexedDB | – | Empty state |

### Patch level

The release pages send no CORS headers, so the browser cannot read them. The workflow generates `data/windows-releases.json` every day; the date appears in the footer and is marked as outdated after seven days. If the refresh fails, the workflow warns and deploys the committed file.

- The target is the latest security (B) or out-of-band release of the feature version. Optional previews (C/D) are not required.
- The level compares the **months** of the installed and the latest release. A device in the current month counts as current even if a newer out-of-band revision exists; its detail view points this out. On Patch Tuesday, all devices become "one month behind" until they update.
- Hotpatch builds are taken from Microsoft's hotpatch calendar.
- Whether a version is still supported is a separate property and not a patch level. A supported version is measured against its own latest update. An unsupported version gets no more regular updates, so it is measured against the newest Patch Tuesday of all versions.
- Support depends on the edition: for example, Home/Pro and Enterprise lose support at different times. v1.0 does not expose the edition, hence the isolated beta call in [`src/graph/beta.ts`](src/graph/beta.ts). If the edition is unknown, a version only counts as unsupported once it is unsupported for all editions.
- Extended Security Updates (ESU) enrolment is not visible in Intune. Such devices stay "unsupported", with a note if their patch level suggests ESU.
- Revisions missing from the release data are "unknown" and never guessed.

The KB number is **derived** from build and revision. Intune offers no complete inventory of installed updates.

### Lenovo BIOS

The view shows the current state only. It is not part of the update risk, the key figures, the alerts or the trend.

**Installed version.** Intune returns `systemManagementBIOSVersion` only when a single device is read, so the app sends one `GET` request per Lenovo device. This happens only while the view is open, or for one device when its details are opened. At most ten requests run at the same time. If Graph throttles, all requests to Intune pause and throttled devices are read again, see [Throttling](#throttling). Leaving the view cancels the requests, and returning continues with the missing devices. Results stay in memory until **Refresh** or the end of the session and are never stored. With 200 ms per answer, 2,000 devices take about 41 seconds.

Devices count as Lenovo clients if their manufacturer is "Lenovo" in any spelling and the model does not contain "ThinkSystem".

**Latest version.** Lenovo's servers send no CORS headers, so the workflow generates `data/lenovo-bios.json` ([`scripts/fetch-lenovo-bios.mjs`](scripts/fetch-lenovo-bios.mjs)):

| Source | Used for |
|---|---|
| `download.lenovo.com/cdrt/td/catalogv2.xml` | Machine types, model names, latest version and date |
| `download.lenovo.com/catalog/<type>_win11.xml` and `_win10.xml` with the linked packages | Severity, BIOS ID, further BIOS families, newer versions |
| `download.lenovo.com/bsco/public/allModels.json` (BIOS simulator) and the old `cdrt/td/catalog.xml` | Machine types that are missing in the main catalog |

- The workflow knows nothing about a tenant. It always processes all known machine types.
- If the two catalogs differ, the newer version counts. The severity is taken only from the package of exactly this version; otherwise it is "Not specified". On 2026-12-29, 96.6 % of 3,020 machine types had a severity.
- Catalogs are requested with at most eight connections and `If-Modified-Since`, and packages only once. They are kept in the Actions cache. Data younger than 20 hours is reused.
- Incomplete or implausible data is rejected. In this case the workflow warns and deploys the last valid data. The footer shows the date, and data older than seven days is marked as outdated.

**Comparison rules** ([`src/domain/bios.ts`](src/domain/bios.ts)), based on the entries of the catalogs:

1. The machine type is the first four characters of the model, for example `21CB` in `21CBCTO1WW`. Product names are not assigned to a machine type.
2. The first four characters of a BIOS ID are its family: `N3AET93W (1.58 )` belongs to `N3AE`, `M1XKT63A_1.0.0.3F` to `M1XK`. Many machine types have several families. The entry of the installed family is used, and versions of different families are never compared.
3. Within a family, the two characters after the family decide. After `99` comes `A0`. If one side has no ID, the numbers are compared part by part, so `1.10` is newer than `1.9`. A plain number is only compared if the machine type has a single family.
4. The second part of `M1XKT63A_1.0.0.3F` repeats the counter in another notation and is ignored. The version of the embedded controller is ignored, too.

| Status | Meaning |
|---|---|
| Up to date | Same version as the catalog, or newer (with a note) |
| Outdated | Demonstrably older |
| Not comparable | Unknown format, other family, or ambiguous |
| Model not in catalog | No machine type in the model, or no BIOS data from Lenovo |
| No BIOS data in Intune | Intune has no value |
| Request failed | The request for this device failed; it can be repeated |

The percentages refer to assessable devices ("Up to date" and "Outdated") only.

**Limits.** Intune refreshes hardware data only [every seven days](https://learn.microsoft.com/intune/device-management/inventory-and-status/device-details), so a recent update can appear late. Lenovo's support page can list a version some days before the catalogs do, and its dates can differ by a few days from those of the catalogs. In a comparison on 2026-12-29, the versions of 21CB, 11JN, 20N3, 21NS and 11JA matched the support page; for 21K5 the page already listed 1.53 while the catalogs still contained 1.52.

### macOS, iOS/iPadOS and Android

The three views show the current state only. These devices are not part of the key figures for Windows, the update risk, the update alerts, the trend, **BIOS** or **Apps**.

**Loading** ([`src/data/usePlatforms.ts`](src/data/usePlatforms.ts)). One list of `GET /v1.0/deviceManagement/managedDevices` serves all three views. It is read when one of them is opened for the first time.

- The list has no filter and therefore also contains the Windows devices, which the app leaves out. With `operatingSystem ne 'Windows'`, the views stayed empty in a real tenant on 2026-12-30, although devices were enrolled. According to [one report](https://techcommunity.microsoft.com/idea/microsoft365developerplatform/error-filter-with-manageddevices-operatingsystem/3092210), Intune then returns only Windows devices. The Graph reference names no filter for this property.
- The list behaves like the list of apps: loaded pages are shown at once and kept, loading can be canceled and continued, and it pauses while a Windows view is open. All requests share the [throttling](#throttling) with the other requests to Intune.
- **Refresh** discards the list only if it was loaded before. It is read again as soon as one of the three views is open.
- The companies of the primary users are read after the list, and only for users that the Windows devices do not already cover. Without `User.Read.All`, the device category is used.
- The devices stay in memory until the end of the session. They are never written to IndexedDB, `localStorage` or logs.

**Platform** ([`src/domain/platforms.ts`](src/domain/platforms.ts)). The beginning of the operating system name decides, regardless of case: `mac`, `ios`, `ipad`, `iphone` or `android`. Every view states how many devices have another name, for example Linux or ChromeOS.

**Managed by.** Microsoft documents the names in the admin center and the values of [managementAgentType](https://learn.microsoft.com/graph/api/resources/intune-devices-managementagenttype), but not which belong together. This table follows the descriptions of the values:

| Value of `managementAgent` | Name |
|---|---|
| `mdm`, `intuneClient` | Intune |
| `configurationManagerClientMdm`, `configurationManagerClientMdmEas` | Co-managed |
| `configurationManagerClient` | ConfigMgr |
| `msSense` | MDE |
| `unknown` or empty | Unknown |
| Everything else, for example `jamf` or `googleCloudDevicePolicyController` | The value itself |

The names Intune, Co-managed and ConfigMgr come from the page on [tenant attach](https://learn.microsoft.com/intune/fundamentals/tenant-attach). The page on [endpoint security](https://learn.microsoft.com/intune/device-security/endpoint-security-devices) uses "MDM" and "MDM/ConfigMgr Agent" for the first two.

**Rules.**

- Versions are compared by number, so `18.10` is newer than `18.9`. Android versions are never called outdated or unsupported.
- The share of compliant devices refers to all devices of the platform in the current selection. The tile names this number.
- "Not compliant" contains only this state. Devices in the grace period or with an error have states of their own in the filter.
- Devices that never checked in count as "No check-in > 14 days".
- Only the company carries over between Windows and the other platforms, and between the platforms. All other filters start empty.

**Limits.**

- The serial number can be missing. According to [Microsoft](https://learn.microsoft.com/intune/device-management/inventory-and-status/device-details), Intune cannot show it for some personally owned Android devices with a work profile. [Android 12](https://developer.android.com/work/versions/android-12) no longer provides it there. Intune does not collect it for devices with [Apple User Enrollment](https://learn.microsoft.com/intune/device-enrollment/apple/user-enrollment-methods-ios), and [Apple](https://support.apple.com/guide/deployment/dep08f54fcf6/web) does not allow it to be queried with account-driven User Enrollment. Neither source names a limit for Macs in particular.
- The model and the product name are the values that Intune reports. The marketing name below the product name comes from Apple's data and says so.
- The version is the one from the last check-in. A device that has not checked in for a long time may already have a newer one. The table and the details say so.
- Apple can release a version for some models only, or later for more models. The app follows Apple's lists, which can describe the devices imprecisely.
- According to the documentation of [device filters](https://learn.microsoft.com/intune/fundamentals/filters/ref-device-properties), Macs can report a family such as `MacBook Pro` instead of a model. The exact model comes from the [product name](#product-names), which takes one more request per device.
- The hardware model of the admin center (**Device inventory** > **System Info**, for example `MK1A3LL/A`) is not shown, see [Hardware model](#hardware-model).
- Excel can read a serial number such as `00123` in a CSV file as a number. The Excel export keeps it as text.
- Security alerts cover all platforms, but they are only linked to Windows devices, see [Known limitations](#known-limitations).

#### Version status of Macs, iPhones and iPads

Every Mac, iPhone and iPad gets a status for its version ([`src/domain/appleRating.ts`](src/domain/appleRating.ts)). Android versions are not rated, because the app knows no release data for them.

**Release data.** Apple's servers send no CORS headers, so the workflow generates `data/apple-releases.json` ([`scripts/fetch-apple-releases.mjs`](scripts/fetch-apple-releases.mjs)) with every deployment and at least once a day. The browser never contacts Apple. The generator knows neither the tenant nor its models.

| Source | Used for |
|---|---|
| [Apple security releases](https://support.apple.com/en-us/100100) and the linked lists of earlier years | Versions, release dates, devices, and whether a release fixed published security issues (CVE) |
| Apple's version service `gdmf.apple.com/v2/pmv` | Second source for the versions, and the identifiers of the devices of each version |
| Apple's pages about [compatible Macs](https://support.apple.com/en-us/102767), iPhone and iPad models | Names of the models, identifiers of the Macs, newest compatible macOS |
| [SOFA](https://sofa.macadmins.io) (Mac Admins Open Source, [Apache-2.0](https://github.com/macadmins/sofa/blob/main/LICENSE)) and the [ipsw.me](https://ipsw.me) API | Only to link identifiers with names. A name is accepted only if Apple uses it. |

- The version service names dates of its own that differ from the release dates, so all dates come from the security releases. Its `ExpirationDate` says how long Apple offers a version, not when support ends. The app does not use it.
- The service uses a certificate of Apple's own root CA. The generator trusts the [Apple Root CA](https://www.apple.com/certificateauthority/) for this one host only ([`scripts/lib/apple-root-ca.pem`](scripts/lib/apple-root-ca.pem)). Certificates are always validated.
- The newest version of each device class has to be in both sources. Missing pages, fewer entries than expected or a step backwards count as incomplete. The workflow then writes a warning and deploys the last valid data with its date. An outage at Apple never blocks a deployment.
- Betas are not part of the sources. A security response such as "26.2 (a)" is an addition to its version and does not change the rating.
- The footer of both views and the version catalog show the date of the data. After seven days, it is marked as outdated.

**Status.** The first rule that applies decides:

| Status | Rule |
|---|---|
| Not assessable | Version missing or not readable, outside of the release data (for example a beta), or unclear whether iPhone or iPad |
| No more security updates (estimated) | The installed major version probably receives no more security updates, see below. This also applies if the model cannot run a newer one. |
| Up to date | Newest version for the model. If a newer one exists for other models, the status says so. |
| Outdated | A newer update of the installed major version exists, or further updates only come with a newer major version |
| Latest update of an older major version | All updates of a major version that still receives them are installed, but the model can run a newer one |

- Macs, iPhones and iPads are rated separately, because Apple often releases different versions for them. Product name, model and operating system decide about the class, in this order.
- Versions are compared number by number. The build in "26.2 (25C1)" is ignored. Distances are measured in days between releases, never in major numbers, because Apple skipped from 18 to 26.
- **Behind for** counts the days since the first newer version for the device that was released after the installed one. Without the second condition, an update such as 26.7.5 would count as behind since 27.0, which is older.
- If the release data does not contain the installed version, but does contain the ones before and after it, the version is rated and the details say so.
- Percentages refer to the assessable devices of the current selection. The tiles name this number.

**Estimated end of security updates.** Apple states no end of support. The app assumes it when a major version has received no update with published security fixes for more than 180 days, although a newer major version has. All views and exports mark this as an estimate and state the last security update. If such a version receives another update, the status changes with the next release data. The estimate uses the date of the release data instead of today, so an outage of the source never makes a version look unsupported.

The 180 days were checked on 2026-12-30 against 200 pauses between security updates of the same major version and device class since 2018:

| Limit in days | 90 | 120 | 150 | **180** | 200 | 240 | 270 | 365 | 450 |
|---|---|---|---|---|---|---|---|---|---|
| Pauses that were longer, so the estimate would have been wrong for some time | 24 | 19 | 17 | **7** | 7 | 6 | 3 | 2 | 0 |

All seven were updates for old iPhones and iPads: iOS 12 (342 days), 15 (434 days), 16 (245 days) and 17 (224 and 264 days), in part for both classes. The longest pause of macOS was 137 days. A higher limit would report the end of a version much later and still miss some of these cases, so 180 days stayed.

Apple [does not fix all known security issues](https://support.apple.com/guide/deployment/depc4c80847a/web) in older major versions, even while they still receive updates. "Latest update of an older major version" therefore is not equal to "Up to date".

**Models.** The product name decides if it is loaded and Apple's data contains it, see [Product names](#product-names). Otherwise the model counts. Intune usually reports the names of iPhones and iPads, for example `iPhone 13`. The app compares names without regard to spelling, for example `(12.9")` and `12.9-inch`, and also understands identifiers such as `iPhone14,5`. Each model counts as able to run what Apple's lists state for it. An ambiguous name gets the values that are true for all its models. Without a match, the status shows "Compatibility of this model unknown": the device is rated against its class, and the app does not claim that it can or cannot run a newer major version. On 2026-12-30, the file contained 297 models.

#### Product names

A Mac can report the family `MacBook Pro` as its model, and `iPad Air` can be the first generation or any later one. The product name, for example `Mac15,3` or `iPad8,12`, is exact. The app reads it for Macs, iPhones and iPads ([`src/data/useAppleHardware.ts`](src/data/useAppleHardware.ts)).

**Source.** Graph beta `GET /deviceManagement/managedDevices/{id}?$select=hardwareInformation`, property [productName](https://learn.microsoft.com/graph/api/resources/intune-devices-hardwareinformation?view=graph-rest-beta). `DeviceManagementManagedDevices.Read.All` is enough. According to the [documentation](https://learn.microsoft.com/graph/api/resources/intune-devices-manageddevice?view=graph-rest-beta), a list returns these properties without their values. They need a request for a single device, so the app does not ask the list for them.

**Loading.**

- The device list appears at once, rated by model. The product names follow for the devices of the open view, at first for those whose model is unknown. macOS and iOS/iPadOS only read their own devices. Nothing is read for Android and Windows.
- Until all are read, the version status, the tiles and the charts are marked as provisional. A table that is sorted by a value that can still change keeps its order until **Sort again** is pressed.
- Loading can be canceled and continued. It pauses in other views and keeps what it has. The device with open details is read next. All requests share the [throttling](#throttling) with the other requests to Intune.
- A device that fails does not stop the others and can be read again. If Graph denies all of them, both views work with the models as before.
- **Refresh** discards the product names. They stay in memory only.

**Match** ([`src/domain/appleRating.ts`](src/domain/appleRating.ts)).

1. The product name counts if Apple's data contains it. It also tells an iPhone from an iPad.
2. Otherwise the model counts, as described above.
3. Without either, the status shows "Compatibility of this model unknown".

If product name and model belong to different devices, the product name counts, and the details say so. They also tell why a product name did not help: not loaded yet, not reported by Intune, request failed, or not contained in Apple's data. The card **Model match** counts the devices without a match and lists the values that Intune reports for them.

**Limits.** Intune updates the product name about once a week, so it can be missing for a new device. It is only available if Intune has the right to query [device information](https://developer.apple.com/documentation/devicemanagement/device-information-command). Microsoft does not document for which personal devices this is not the case.

#### Hardware model

The admin center shows a part number such as `MK1A3LL/A` as **Hardware model**. The app does not show it, because no source that it could use is documented:

| Source | Finding on 2026-12-30 |
|---|---|
| `hardwareInformation` | Only has `model` and `productName`. Neither is described as a part number. |
| Relationship `deviceInventories` of `managedDevice` (beta) | Neither part of the [reference](https://learn.microsoft.com/graph/api/resources/intune-devices-manageddevice?view=graph-rest-beta) nor of Graph's public beta schema (`$metadata`). Users [report](https://techcommunity.microsoft.com/discussions/microsoft-intune/intune-app-inventory-graph/4524828) `403` outside of the admin center. |
| Intune [data platform](https://learn.microsoft.com/intune/advanced-analytics/ref-data-platform-schema) | Lists `HardwareModel` for Android and Windows only. |

A test in a real tenant is still open. Apple calls the value [ModelNumber](https://developer.apple.com/documentation/devicemanagement/deviceinformationresponse/queryresponses-data.dictionary) and provides it on Macs with Apple silicon only. The app never derives it from the product name.

#### Measurements

**Simulated** on 2026-12-30 in Chrome with 10,000 synthetic devices across the three platforms, without Windows devices, and answers after 40 ms:

| Entries per page | Requests for devices | First devices | Complete list | With companies | JavaScript memory | Longest block |
|---|---|---|---|---|---|---|
| 1,000 | 10 | 0.2 s | 1.0 s | 1.2 s (11 requests) | 12 MB (5 MB before) | below 50 ms |
| 100 | 100 | 0.1 s | 5.0 s | 5.2 s (11 requests) | 12 MB (5 MB before) | 51 ms |

Searching, sorting and switching between the three views take less than 30 ms. The real time depends on the response time and the page size of Graph.

**Product names, simulated** on 2026-12-30 in Chrome with 2,500 Macs and 2,500 iPhones, of which 60 % only report a family, and answers after 100 ms:

| View | Requests for product names | Devices visible | All product names |
|---|---|---|---|
| macOS | 2,500 | 0.3 s | 28 s |
| iOS/iPadOS, opened afterwards | 2,500 | at once | 27 s |

No device was read twice, and nothing blocked the page for more than 50 ms while loading. Sorting, searching and opening details took less than 0.3 s meanwhile. In a real tenant, the throttling of Graph can make this take much longer.

### Installed apps

The view shows the current state only, without history. It is not part of the update risk, the key figures, the alerts or the trend. The source is what Intune calls [Discovered apps](https://learn.microsoft.com/intune/app-management/discovered-apps).

**Two data bases.** The view always states which one is active, and so does every row of an export.

| | Entire tenant (default without device filters) | Selected devices only |
|---|---|---|
| Source | One list with an entry per app version, counted by Intune | The apps of each selected device, counted by this app |
| Device filters such as the company | Have no effect | Choose the devices |
| Requests | One per page of the list | At least one per device |
| Unique devices per app | Not known | Known |

The evaluation of selected devices starts only with a click on a button that names the number of devices. Until all of them have been read, the figures are marked as preliminary. Devices whose request failed and devices that reported no apps are listed separately. If the selection changes, known devices are reused, and further devices are read only after another click. The data basis is not part of a shared link, so opening a link never starts an evaluation.

**Loading.** The list is read when the view is opened, the devices of a version when it is selected, and the apps of a device when the section in its details is opened.

- If device filters such as the company are active, the list of the entire tenant is not loaded on its own. The view offers to evaluate the selected devices or to load the entire tenant.
- Loaded entries are shown at once. Until the list is complete, the figures, the table and every row of an export are marked as preliminary.
- Every received page is kept. After a cancellation, a failure or a visit to another view, loading continues with the missing page. If the link to that page has expired, the list is read from the beginning once, without duplicates.
- **Refresh** in the header does not affect app data, because Intune updates it once a day at most. The view shows when the data was loaded and has its own action **Reload apps**. The old list stays visible until the new one is complete.
- All results stay in memory until the end of the session. They are never written to IndexedDB, `localStorage` or logs. The URL only contains the filters and the search text of the user.

**Calculation** ([`src/domain/apps.ts`](src/domain/apps.ts)):

1. Entries belong to the same app if name and publisher are equal. Only case and surrounding spaces are ignored. Similar names, architectures and versions in names are never merged.
2. Versions are compared numerically part by part, so `1.10` is newer than `1.9`, and `1.0` equals `1.0.0`. If an app has several versions and one of them consists of more than numbers and dots, the newest one "cannot be determined".
3. **Newest detected version** is the highest version found in the current data basis, not the vendor's latest version. The app does not call any version outdated or insecure.
4. **Installations** is the sum over all versions. A device with two versions counts twice. "Devices" always means unique devices.
5. A missing version or publisher is "Not specified". It does not count as a version or publisher and is ignored when the newest version is determined, but its installations are part of the total.
6. Only entries with the platform `windows` are included. The view shows the number of entries without a known platform. The apps of a single device need no such check, because all devices of the dashboard run Windows.

**Limits.**

- According to [Microsoft](https://learn.microsoft.com/intune/app-management/discovered-apps), Intune never collects unmanaged apps on personal devices. Win32 apps are collected about every 24 hours and require the Intune Management Extension, Store apps about every seven days. New and co-managed devices can have incomplete data. A missing app therefore does not prove that it is not installed.
- The number of devices that Intune counts for a version can differ from the devices it lists, and from the device list of the dashboard. The dialog shows all three numbers.
- The relationship between a device and its apps exists only in the beta version of Graph. If it changes, the device details and the evaluation of selected devices are affected, but not the tenant-wide figures.
- Excel can read a version such as `1.10` in a CSV file as a number or a date. The Excel export keeps it as text.
- Microsoft plans to replace Discovered apps with the [enhanced app inventory](https://learn.microsoft.com/intune/app-management/deployment/enhanced-app-inventory), which is collected several times a day. On 2026-12-29, Graph had no documented way to read it, so it is only a possible later source.

**Simulated** on 2026-12-29 in Chrome with synthetic answers after 40 ms and 50 entries per page:

| Case | Requests | Time | JavaScript memory | Longest block |
|---|---|---|---|---|
| Tenant with 10,000 app versions | 200 | 9 s | 12 MB (7 MB before) | below 50 ms |
| Evaluation of 2,000 devices with 150 apps each | 6,000 | 31 s | 19 MB | 55 ms |

Searching, sorting and filtering take less than 60 ms in both cases. The real time depends on the response time and the page size of Graph.

### Throttling

**Documented limits.** For [Intune devices](https://learn.microsoft.com/graph/throttling-limits#intune-devices-service-limits), which include `detectedApp` and `managedDevice`, Microsoft states 2,000 requests in 20 seconds per app and tenant, and 4,000 per tenant for all apps (checked on 2026-12-30). Most other Intune resources have half of that. In a real tenant, Graph nevertheless answered the list of detected apps with `429 TooManyRequests` after about 4,950 entries, which is about 99 requests at 50 entries per page. A stricter limit for this list is not documented, so the app does not rely on a number.

**Behaviour** ([`src/graph/throttle.ts`](src/graph/throttle.ts), [`src/graph/paged.ts`](src/graph/paged.ts)):

- All requests to Intune share one state: devices, editions, BIOS versions, the list of apps, the devices of a version and the apps of a device. If one of them is throttled, all of them wait. Entra ID and the security alerts are not affected.
- The wait follows `Retry-After`. Graph allows browsers to read this header (`Access-Control-Expose-Headers`, checked on 2026-12-30). If it is missing, the app waits 2, 4, 8, 16, 32 and then 60 seconds, each reduced by up to a quarter at random.
- Before the first throttled request, the pace is not limited. After it, the app sends half as many requests per second as before, and 10 % more after every 20 successful ones. It keeps this pace until the page is reloaded.
- App data and BIOS versions give up only after ten minutes without any answer. Everything else, and every other kind of error, is limited to five attempts.
- Pages are always requested one after the other. The app uses neither parallel page requests nor `$batch`.

**Simulated** on 2026-12-30 with 20,000 app versions, 50 per page. The first two rows were measured in Chrome with answers after 40 ms, the last one with a simulated clock and answers after 200 ms:

| Limit of the service, without `Retry-After` | Requests | Of these, throttled | Time | JavaScript memory |
|---|---|---|---|---|
| None | 400 | 0 | 22 s | 14 MB (4 MB before) |
| 200 requests in 20 seconds | 403 | 3 | 40 s | 14 MB (4 MB before) |
| 100 requests in 60 seconds | 413 | 13 | 4.5 min | – |

**Measured** on 2026-12-30 in a real tenant, one page after the other:

| Question | Result |
|---|---|
| Entries per page | 50 |
| `$top` of 100, 500 and 1,000 | Ignored, still 50 entries |
| Filter `platform eq 'windows'` | Rejected with HTTP 400 |
| Requests before the first `429` | 106 in 21 seconds, after a few others |
| `Retry-After` in a `429` | Not readable in all 13 cases |
| Complete list | 302 requests, 13 of them throttled, 203 seconds, without any action by the user |

The times suggest a limit of about 100 requests per minute for this list. Because neither `$top` nor the filter saves requests, the app uses none of them.

To repeat the measurement:

1. Run `npm run dev`, open <http://localhost:5173/intune-dashboard/> and sign in.
2. Open <http://localhost:5173/intune-dashboard/?measure=full> in the same tab and open the console of the browser. `?measure=1` only compares the first pages.
3. Wait for `measure done`. The lines contain counts, times and header values, but no names, IDs or tokens. `missing` is the number of Windows entries that a variant loses compared with the plain list.

The measurement is part of the development server only, not of the deployed site.

### Update risk

The score from 0 to 100 is **calculated by this app** ([`src/domain/risk.ts`](src/domain/risk.ts)) and is not a Microsoft Defender score. The device details list every reason with its points.

| Factor | Points |
|---|---|
| Patch level | 1 month 15, 2 months 35, 3 or more months 55, unknown 30 |
| Version not supported | 25 |
| Last sync | more than 7 days 5, more than 14 days 10, more than 30 days 20 |
| Compliance | not compliant, error or conflict 10; unknown or grace period 5 |

Levels: low below 25, medium from 25, high from 50, critical from 75. Without release data there is no score.

### Threat state

The Defender for Endpoint API (`https://api.security.microsoft.com/api/machines`) cannot be called from a browser: it answers the CORS preflight request with `401` and without CORS headers (checked on 2026-12-29). A proxy would contradict the static design. The app therefore shows the threat state that Intune receives from the connected partner and labels this source. It never presents it as the Defender risk score.

### Company

Intune has no company field. [`src/domain/company.ts`](src/domain/company.ts) uses the primary user's `companyName`, then the Intune device category, then "Unknown". The detail view names the source.

### Trend

No suitable historical Microsoft source was found for this permission set. History starts at the first use in the current browser, and a value exists only for days on which the dashboard was opened. A snapshot contains device counts per company, version, build, manufacturer and patch level, plus the number of unsupported and not synchronized devices, separated by tenant and kept for at most 400 days. It contains no device or user names. **Delete history** removes it.

Snapshots of versions before 2026.12.29.20 stay unchanged. They did not separate two from three or more months and did not count devices without a sync. These values appear as missing ("–", interrupted line), never as zero.

### Differences to the reference dashboard

Design and features follow an internal "Windows Update Dashboard" with a server. These calculations differ on purpose:

| Topic | Reference | This app | Reason |
|---|---|---|---|
| End of support | Enterprise/Education dates for all devices | Date of the device's edition | Home and Pro end a year earlier |
| Unlisted revision | Uses the closest older release | Unknown | Values are never guessed |
| Target of a supported version | Newest Patch Tuesday of all versions | Latest update of the same version | Microsoft may not have published an update for every version yet |
| Latest update shown | Includes optional previews (C/D) | Security and out-of-band updates only | Previews are not required |
| Patch level bar | Also ignores the Windows and sync filters | Ignores only its own filter | Consistent with every other element |
| Trend filters | Company only | Company, version, build, manufacturer | The snapshots contain these values |
| Risk score without release data | Every device counts as unknown | No score | A missing source is not a risk |

Not adopted because they need a server, more permissions or several tenants: background cache, webhook, app-only access, tenant selection, and the Intune feature update report, whose export job requires a write permission.

## Architecture

```
scripts/      build version, generators for release and BIOS data, CSP
src/auth/     MSAL redirect flow, admin consent, scopes, error classification
src/graph/    GET-only client (retries, cancellation), shared throttling, resumable lists, endpoints, beta calls
src/domain/   pure logic: builds, patch level, company, update risk, BIOS comparison, app versions, other platforms, version status of Apple devices, key figures, alerts, view state, search, export
src/i18n/     language detection, dictionaries, number and date formats
src/data/     data source interface, dashboard state, IndexedDB history
src/demo/     synthetic data source
src/dev/      measurement for the development server, not part of the build
src/ui/       Preact components
tests/        unit tests (Vitest) and end-to-end tests (Playwright)
```

- **Preact** as UI framework: component model and hooks at a few kilobytes. The app needs no router or state library.
- **No chart library:** the app needs bars, columns and one line chart. Small HTML/SVG components are accessible, follow the theme and work with the strict CSP without inline styles in the markup.
- **fflate** (MIT, no dependencies) compresses the Excel file. It is loaded with the first Excel export.
- **MSAL** (`@azure/msal-browser`) is loaded only when a sign-in is possible, not in demo mode.
- **No translation library:** a small typed module covers texts with parameters, plural forms (`Intl.PluralRules`) and formats. `src/domain` returns codes and message keys, never sentences, so links, filters and the stored trend do not depend on the language.
- **View and filters are in the URL fragment** (`#/overview?company=…`). Deep links and reloads work on GitHub Pages without a fallback page, and filter values such as company names are never sent to the web server. Links to the earlier views (`#/devices`, `#/trend`, `#/risk`) lead to the matching section. The filters for BIOS status, severity and machine type exist only in the view **BIOS**, because the other views do not load BIOS data. The same applies to the search and the filters for apps, and to `managed`, `ownership`, `compliance`, `osVersion` and `model` in the views for the other platforms. `versionStatus`, `behind`, `productName` and `match` exist only for macOS and iOS/iPadOS. Those views ignore the filters for Windows.
- Every source loads and fails independently. Older data stays visible while a refresh runs or after it failed.

### Security

- Tokens are kept in `sessionStorage`. Redirects start only after a click, so a failing sign-in cannot loop.
- The Content Security Policy is a meta tag, because GitHub Pages cannot send custom headers. It allows scripts and styles from the own origin only, and connections to Entra ID and Graph.
- API data is rendered as text only. CSV and Excel exports neutralize spreadsheet formulas. Links to alerts are limited to Microsoft hosts, links to BIOS downloads to `pcsupport.lenovo.com`.
- The Graph client offers no method other than `GET` and refuses paging links to other hosts.

## Versioning

The build version has the format `YYYY.MM.DD.Commit`, where `Commit` is the number of commits including the new one. [`VERSION`](VERSION) is the single source of truth. The pre-commit hook runs all checks and updates the file; `npm ci` activates the hook. The workflow rejects a push whose version does not match, and the footer shows the version. Do not use `git commit --amend`: it would count the commit twice.

## Test status

- **Automated, on every push:** unit tests, and end-to-end tests in Chrome, Edge and Firefox against the production build. Microsoft Entra ID and Graph are simulated at the network level with synthetic data; the app and MSAL run unmodified.
- **Languages:** the end-to-end tests open every view, dialog and error state with a German, an English and an unsupported browser language and search all visible texts and labels for the other language. Unit tests compare the dictionaries and find texts that are written directly in the code.
- **Manual, 2026-12-29:** a tenant administrator confirmed that sign-in and the redesigned dashboard work on the live site with a real account (version 2026.12.29.36), and that the installed BIOS versions of three Lenovo devices match the Intune admin center (version 2026.12.29.45). The administrator also confirmed that the live site works in English with a real account (version 2026.12.29.60).
- **Installed apps:** automated tests use synthetic data only. Loading the complete list despite throttling was confirmed in a real tenant on 2026-12-30. A comparison with Discovered apps in the Intune admin center is still open.
- **macOS, iOS/iPadOS and Android:** automated tests use synthetic data only. The first version showed no devices in a real tenant because of its filter, see [above](#macos-iosipados-and-android). Since the correction, the views for macOS and iOS/iPadOS show the devices of a real tenant. The number of devices per platform has not been compared with the Intune admin center yet.
- **Version status of Apple devices:** automated tests use invented versions and devices, the generator was run against the real sources. On 2026-12-30, a tenant administrator confirmed that Macs, iPhones and iPads on the live site match the Intune admin center (version 2026.12.30.105).
- **Product names:** automated tests use synthetic devices only. Whether they reduce the number of devices without a match in a real tenant, and whether they match the Intune admin center, has not been checked yet.
- **Simulated only:** declined consent, Conditional Access, missing roles, expired sessions and throttling.

## Known limitations

- The Defender risk score is not available, see [Threat state](#threat-state).
- `frame-ancestors` is not possible in a CSP meta tag. GitHub Pages therefore offers no protection against embedding the site in a frame.
- When a filter is active, alerts without a matching Intune device are hidden.
- An alert is linked by Entra device ID, otherwise by host name if exactly one device has that name. Only Windows devices are considered. An alert for a Mac or a mobile device therefore appears as "not in Intune", and it could be linked to a Windows device with the same host name.
- GitHub disables scheduled workflows in public repositories after 60 days without repository activity. The footer then marks the release data of Microsoft, Apple and Lenovo as outdated; re-enable the workflow on the **Actions** page.
- Only the global Microsoft cloud is supported, not national clouds.

## Licence

Public domain, see [LICENSE](LICENSE).
