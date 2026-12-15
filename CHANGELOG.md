# Changelog

## 0.1.1

- Added bundled Home Assistant brand icons (`icon.png` and `icon@2x.png`),
  unit tests for brand assets, and enabled full HACS brand validation in CI.
- Refined both Lovelace cards (`custom:alperia-supply-card` and
  `custom:alperia-bill-estimate-card`) with visual polish, improved
  offline/waiting states, proper number-format locale mapping, and accented
  Italian labels.
- Added README brand icon, header banner, and light/dark Lovelace card
  showcase wall.

## 0.1.0

First version.

- Direct JWT login and automatic token refresh against the Alperia Customer
  Portal API (`https://alp-ml-portali-prod.skylabs.work/api/privatearea/...`),
  with multi-customer selection and native re-authentication flow.
- Pure-Python parsers (zero external dependencies) for the official Alperia
  invoice Excel detail (`.xlsx`) and ARERA invoice PDF, cached in `.storage`
  per invoice so already-parsed documents are never re-downloaded.
- 35 entities per electricity supply across Sensor, Binary Sensor, Button and
  Calendar platforms: billing, open balance, 12-month spend, commodity energy
  unit price, ARERA Energy Receipt breakdown, F1/F2/F3 consumption bands,
  monthly history, peak power drawn (`PMax`), 2G meter index readings, contract
  metadata, economic conditions expiry alerts, and unread portal notifications.
- Two native Lovelace cards served directly by the integration via
  `lovelace_card.py` with independent SHA-256 cache busting, `<ha-form>` visual
  editors, and Home Assistant light/dark theme tokens:
  - `custom:alperia-supply-card`: interactive F1/F2/F3 consumption and bills
    charts (`6M / 12M / Year`), customizable Alperia entity badges, configurable
    metric tiles, dismissible offer expiry alert, custom title/subtitle, and
    tabbed `<dialog>` details (Bills, Costs, Meter, Contract).
  - `custom:alperia-bill-estimate-card`: live monthly bill estimator (accrued
    and end-of-month projection) using ARERA tariff rates auto-extracted from
    your latest Alperia Excel/PDF bill plus a monthly `kWh` sensor, with an
    inline SVG donut chart and a 3-tab `<dialog>` (ARERA Breakdown, kWh
    Simulator, Auto-Detected Tariffs with calibration check).
- Admin-only actions (`alperia.refresh`, `alperia.download_invoice_pdf` saving
  safely into `media/alperia/` and refusing `www`), anonymized Diagnostics
  export, and `icons.json`.
- Italian, English, and German translations.
