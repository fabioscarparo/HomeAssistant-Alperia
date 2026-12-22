# Changelog

## 0.1.3

- **Billed kWh**: credits with negative kWh are subtracted, Peak/OffPeak and F23
  lines are told apart, and a single spread line (without bands, or for the whole
  bill) no longer doubles the kWh. Same rules in `parsers.py` and in the bill
  estimate card.
- **Billed months**: taken from the invoice period first, so an adjustment for an
  older month, or an Excel detail without dates, no longer changes
  `fixed_monthly_cost`.
- **Average monthly bill**: each month counts once, also with credit notes and
  reissued bills.
- **Invoices issued**: shows the real total again when the customer has one supply.
- **Document cache**: data from an older parser stays marked as old until its
  document is parsed again, also after a 404. Cached bills are parsed again once.
- **Diagnostics**: service requests are only counted, never exported.
- **New supplies**: when Alperia gives a supply a new code, its entities are added
  without a restart. Cards set on the old device need the new one selected.
- **Recorder**: long lists (bills, line items, monthly history) are no longer
  stored in the history database, where they could exceed the 16 KB limit.
- **Reading type**: a bill with at least one estimated month is reported as
  estimated, and each entry of `periods` has its own `reading_type`.
- **Monthly history**: a month never shows the bill of another year, and a
  bimonthly bill is shown on both its months.
- **Bill estimate card**: one-off adjustments no longer change the estimated
  prices, the TV fee is right after an October-November bill, the last bill is
  compared per month, and the simulator presets follow the slider.
- Both cards follow the "None" number format like the rest of Home Assistant.

## 0.1.2

Fixes reported in [#1](https://github.com/fabioscarparo/HomeAssistant-Alperia/issues/1) (thanks to `@cash83`):

- **POD/PDR fallback for re-coded supplies**: when Alperia migrates a contract to a
  new `supplyCode` while invoices still reference the legacy code, invoices now
  match by POD/PDR (preferring the active supply when multiple supplies share a
  POD, and never reassigning invoices whose `supplyCode` belongs to a known supply).
- **Per-supply `invoice_count`**: count matched invoices per supply instead of
  using the customer-wide `totalCount`.
- **Bimonthly PDF `Dettaglio consumi` parsing**: scan all monthly blocks down to
  the table footer, sum F1/F2/F3/F0 and Peak/OffPeak values across months, keep the
  overall max kW, and expose per-month `periods`.
- **Indexed tariff (PUN + spread) deduplication**: count `ENERGIA*` and `PERDITE*`
  kWh once per `(period, band)` while summing costs across components in both
  `parsers.py` and `alperia-bill-estimate-card.js`, preventing halved energy/grid
  unit prices and doubled kWh/losses.
- **Per-month normalization for bimonthly bills**: normalize `fixed_monthly_cost`
  by `months_billed` and `average_monthly_bill` by total months covered rather than
  invoice count, and align `alperia-bill-estimate-card.js` fallback calculations.
- **Contract-switch protection**: when the latest bill predates the active supply's
  `activationDate`, isolate its `offer_box` under `previous_offer_box`, flag
  `from_previous_contract: true`, and avoid false `offer_expiring_soon` alerts.
- **Document parser cache versioning**: bump `_PARSER_VERSION` so existing installs
  automatically re-parse cached bills after parser updates while preserving old
  data on transient errors and treating 404s as completed.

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
