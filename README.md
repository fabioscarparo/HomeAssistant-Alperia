<p align="center">
  <img src="docs/images/icon.svg" alt="" width="80">
</p>

<p align="center">
  <img src="docs/images/header.svg" alt="Alperia Home Assistant" width="460">
</p>

<p align="center">
  <strong>Your Alperia electricity contract in Home Assistant:<br>
  F1/F2/F3 consumption, meter readings, peak power, bills, ARERA cost breakdown, bill estimator, calendar and native Lovelace cards.</strong>
</p>

<p align="center">
  <a href="https://github.com/fabioscarparo/HomeAssistant-Alperia/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/fabioscarparo/HomeAssistant-Alperia?label=Release&color=00547A"></a>
  <a href="https://my.home-assistant.io/redirect/hacs_repository/?owner=fabioscarparo&repository=HomeAssistant-Alperia&category=integration"><img alt="HACS Custom" src="https://img.shields.io/badge/HACS-Custom-41BDF5?logo=homeassistantcommunitystore&logoColor=fff"></a>
  <a href="https://www.home-assistant.io/"><img alt="Home Assistant 2025.10+" src="https://img.shields.io/badge/Home_Assistant-2025.10%2B-18BCF2?logo=homeassistant&logoColor=fff"></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/License-MIT-333"></a>
</p>

Connects [Home Assistant](https://www.home-assistant.io/) to the
[Alperia Customer Portal](https://customer.alperia.eu/) API to import your
electricity supply details, bills, notifications, and full ARERA invoice
breakdowns (parsed in pure Python from the official bill PDF and Excel detail
with zero extra dependencies).

- **Complete electricity monitoring**: billed consumption, F1/F2/F3 time-of-use
  bands, updated annual consumption, peak power drawn (`PMax kW`), power
  utilization %, and cumulative 2G meter readings (total and F1/F2/F3).
- **Bills & ARERA cost breakdown**: last invoice amount, open balance, 12-month
  spend, monthly average, raw energy unit price (`€/kWh`), variable kWh cost,
  all-in effective kWh cost, fixed monthly charges, TV fee, full Excel line
  items, and PDF download action.
- **Contract & tariff alerts**: active offer, ARERA offer code, economic
  conditions expiry date (`binary_sensor.offer_expiring_soon` triggers 60 days
  before expiry), direct debit (SDD) status, and unread portal notifications.
- **Native Calendar platform**: upcoming bill due dates / SDD debits and tariff
  condition expiry reminders right in Home Assistant's Calendar.
- **Built-in Lovelace cards (`custom:alperia-supply-card` & `custom:alperia-bill-estimate-card`)**:
  served directly by the integration with content-hash cache busting, native HA
  light/dark tokens, `<ha-form>` visual device editors, interactive F1/F2/F3 and
  bill history charts, live monthly bill estimation & simulator, Energy Receipt
  breakdown, and native dialogs.
- **Italian, English, and German**, following each user's Home Assistant language.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/wall-dark.svg">
  <img alt="Alperia Lovelace cards on a Home Assistant dashboard: bill estimate with the projected cost and month progress, cost breakdown with ARERA components, bill simulator, supply card with an overdue bill alert, 12-month bills chart, meter readings by F1/F2/F3 band, two compact supply cards and the bill estimate while the integration is offline, with demo data" src="docs/images/wall-light.svg">
</picture>

## Quick start

1. [Install](#installation) the integration with HACS and restart Home Assistant.
2. [Set it up](#setup) with your `customer.alperia.eu` email and password.
3. Add the **Alperia Luce** or **Alperia Stima Bolletta** card to any dashboard from the card picker.

## Installation

### Requirements

- Home Assistant 2025.10 or later
- [HACS](https://hacs.xyz/)
- An account on the [Alperia Customer Portal](https://customer.alperia.eu/)

### Install with HACS (recommended)

[![Open your Home Assistant instance and open this repository in HACS.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=fabioscarparo&repository=HomeAssistant-Alperia&category=integration)

1. Open **HACS -> ⋮ -> Custom repositories**, add
   `https://github.com/fabioscarparo/HomeAssistant-Alperia` with category **Integration**
   (or click the button above).
2. Search for **Alperia**, select **Download**, and restart Home Assistant.

### Manual installation

Copy `custom_components/alperia/` into the `custom_components/` folder of your
Home Assistant configuration, then restart Home Assistant.

## Setup

[![Open your Home Assistant instance and start setting up a new integration.](https://my.home-assistant.io/badges/config_flow_start.svg)](https://my.home-assistant.io/redirect/config_flow_start/?domain=alperia)

1. Add **Alperia** with the button above, or go to **Settings -> Devices &
   services -> Add integration** and search for **Alperia**.
2. Enter the email and password of your **Area Clienti Alperia** account.
3. If your account is linked to multiple customer codes, choose the one to
   integrate.

Each utility supply becomes a Home Assistant device.

### Authentication

Tokens are kept in memory and renewed automatically via `/api/privatearea/oauth/refresh`.
If a refresh token expires, the integration signs in again automatically using
the stored credentials; if credentials change, Home Assistant prompts for
re-authentication.

### Options

From **Settings -> Devices & services -> Alperia -> Configure** you can adjust:

- **Update interval** (1-24 hours, default 6 hours)
- **Maximum invoices to fetch** (6-36, default 24)
- **Parse latest invoice PDF & Excel** (enabled by default; parsed data is
  cached in `.storage` per invoice so already-parsed bills are never downloaded
  again)

## Entities

### Billing & Costs

| Entity | Description |
|---|---|
| **Last invoice amount** | Latest bill total (€), with full bill metadata and last 12 bills history |
| **Last invoice status** | `paid`, `unpaid`, or `overdue` |
| **Next due date** | Earliest due date among unpaid bills, or latest invoice due / SDD debit date |
| **Unpaid balance** | Open amount left to pay (€), plus unpaid/overdue counts |
| **12-month spend** | Total billed spend over the last 12 months (€) |
| **Average monthly bill** | Average cost per billed month over the last 12 months (€): a bimonthly bill counts as two months |
| **Energy unit price** | Raw electricity commodity price (€/kWh from Excel detail) |
| **Variable kWh cost** | ARERA "Quota Consumi" average variable cost (€/kWh) |
| **Effective all-in kWh cost** | All-in cost per kWh excluding TV fee (€/kWh), with ARERA breakdown and Excel line items |
| **Fixed monthly cost** | Monthly Quota Fissa + Quota Potenza (€) |
| **TV license fee** (diagnostic) | Canone TV included in the latest bill (€) |
| **Invoices issued** (diagnostic) | Total invoice count. With more than one supply, only the downloaded invoices of that supply (see **Maximum invoices to fetch**) |

### Consumption, Power & Meter

| Entity | Description |
|---|---|
| **Last billed consumption** | Latest billed kWh, plus monthly F1/F2/F3/PMax/Bill history |
| **F1 / F2 / F3 consumption** | Billed kWh split by Italian ARERA time-of-use band |
| **Annual consumption** | Updated rolling annual consumption (kWh) |
| **Peak power drawn** | Maximum drawn power across the months of the latest bill (kW) |
| **Power utilization** (diagnostic) | Peak power as percentage of committed power (%) |
| **Committed / Available power** (diagnostic) | Contracted power limits (kW) |
| **Meter reading total / F1 / F2 / F3** | Cumulative 2G meter index readings (kWh), serial, and reading date |

### Contract, Status, Binary Sensors, Calendar & Controls

| Entity | Description |
|---|---|
| **Supply status** | `active`, `under_processing`, `ceased`, or `canceled` |
| **Active offer** | Commercial offer name with full technical & contract attributes (POD, ARERA code, voltage, phase, SDD, distributor, emergency line) |
| **Offer conditions expiry** | Expiration date of the economic conditions |
| **Unread notifications** (diagnostic) | Unread portal notifications count and latest list |
| **Unpaid / Overdue invoices** (`binary_sensor`) | Problem alert when bills are open or overdue |
| **Direct debit (SDD)** (`binary_sensor`, diagnostic) | Active SEPA direct debit status |
| **Offer expiring soon** (`binary_sensor`) | Problem alert when economic conditions expire within 60 days |
| **Calendar** (`calendar`) | Upcoming bill due dates / SDD debits and tariff expiry date |
| **Refresh data** (`button`) | Triggers an immediate refresh from the portal |

## Actions

| Action | Description |
|---|---|
| `alperia.refresh` | Immediately refreshes supply, invoice, and notification data |
| `alperia.download_invoice_pdf` | Downloads an invoice PDF into the media folder (default: `media/alperia/bolletta_<number>.pdf`), outside `www`, for use in notifications, automations, or local file access. Custom `output_path` must be a `.pdf` inside the media folder or `allowlist_external_dirs`; `www` is refused |

Both actions are for administrators only. Automations and scripts can call them as usual.

## Lovelace cards

Two cards register automatically with no manual Lovelace resource needed. Open
**Edit dashboard -> Add card** and search for **Alperia**.

### 1. Alperia Supply Card (`custom:alperia-supply-card`)

- Built on Home Assistant design tokens and Energy Dashboard visuals: clean tile
  header, optional customizable Alperia entity badges, native `42px` segmented
  tab switcher, softly framed stacked-bar Energy stage (CIE LAB shades, rounded
  top corners, interactive hover/tap tooltips), configurable quick metric tiles,
  and a 4-item bottom menu bar with notification dots.
- Deep details open in a tabbed native `<dialog>` (modal on desktop, bottom
  sheet on mobile) covering **Bills** (expandable bill cards), **Costs**
  (ARERA ring gauges, Energy Receipt, and full Excel line items), **Meter**
  (peak power & F1/F2/F3 ring gauges and 2G readings), and **Contract**.
- Visual `<ha-form>` editor with an Alperia device picker, custom title and
  subtitle, icon, accent color, compact mode, offer expiry alert toggle,
  arbitrary Alperia entity badges picker, and per-item toggles for info cards.

<details>
<summary>YAML configuration example</summary>

```yaml
type: custom:alperia-supply-card
device_id: <device id>          # optional: auto-picks the first Alperia supply if omitted
title: Casa Luce                # optional
subtitle: Abitazione principale # optional (defaults to the active offer name)
icon: mdi:transmission-tower    # optional
color: teal                     # optional HA UI color token (defaults to Energy grid blue)
default_tab: consumi            # optional: consumi | bollette
compact: false                  # optional (default false)
hide_expiry_alert: false        # optional: permanently hide offer expiry warning (default false)
badges: []                      # optional: list of Alperia sensor/binary_sensor entity IDs (default: none)
info_cards:                     # optional: consumption, energy_price, peak_power, last_bill (or [] for none)
  - energy_price
  - last_bill
```

</details>

### 2. Alperia Bill Estimate Card (`custom:alperia-bill-estimate-card`)

- Live monthly electricity bill estimator powered automatically by the real
  ARERA tariff rates extracted from your latest parsed Alperia invoice Excel
  and PDF (energy unit price, 10% grid losses, dispatch/capacity, grid & system
  charges, fixed monthly charges, committed power rate, excise including
  <= 3 kW resident exemption detection, VAT, and Jan-Oct TV license fee).
- Pair it with any monthly grid-import `kWh` sensor (for example a monthly
  **Utility Meter** helper on your smart meter / Shelly / inverter grid import
  sensor) to view both **Projected** (end-of-month estimate at your current
  daily pace, compared against your 12-month average) and **Accrued** spend so
  far, with a ring for the days of the month, a cost split bar and breakdown
  tiles.
- Includes a 3-tab native `<dialog>`: **Breakdown** (side-by-side accrued vs
  projected ARERA receipt), **Simulator** (interactive kWh slider & month
  picker), and **Tariffs** (all auto-detected rates plus a calibration check
  against your last real invoice).

<details>
<summary>YAML configuration example</summary>

```yaml
type: custom:alperia-bill-estimate-card
device_id: <device id>                  # optional: auto-picks the first Alperia supply if omitted
energy_entity: sensor.grid_import_month # optional: monthly kWh grid-import sensor (falls back to history)
title: Stima bolletta                   # optional
subtitle: Casa Luce                     # optional (defaults to current month and year)
icon: mdi:receipt-text-clock-outline    # optional
color: teal                             # optional HA UI color token
default_view: projected                 # optional: projected | accrued
include_canone_tv: auto                 # optional: auto | always | never
compact: false                          # optional (default false)
```

</details>

### Frontend cache

Right after installing or updating, reload the browser (**Ctrl+Shift+R**, or
**Cmd+Shift+R** on macOS) or clear the companion app frontend cache if the card
does not appear immediately.

## Updates

The integration polls the Alperia API every **6 hours** (configurable from 1 to
24 hours). Parsed PDF and Excel bill details are cached in Home Assistant's
`.storage` by invoice code, so documents are downloaded only once when a new
bill is issued.

## Troubleshooting

### Sign-in errors

| Message | What to do |
|---|---|
| **Invalid email or password** | Verify your credentials on [customer.alperia.eu](https://customer.alperia.eu/). |
| **Unable to reach the Alperia API** | Check Home Assistant's internet connection and try again. |
| **No customer accounts found** | Make sure your portal login is linked to at least one customer code on the website. |
| **Unexpected error** | The portal may be under maintenance or may have changed. Open an issue with diagnostics attached. |

### Reporting a problem

Open an [issue](https://github.com/fabioscarparo/HomeAssistant-Alperia/issues) with the error
message and the **diagnostics** file: **Settings -> Devices & services ->
Alperia -> ⋮ -> Download diagnostics**. It redacts credentials, emails,
addresses and anonymizes all customer, supply, contract, POD, meter, bill, and
file identifiers.

## Languages

Entity names, setup, options, calendar events, actions, cards and errors follow
each user's language (**Italian**, **English**, and **German**).

## Contributing

How the integration works inside, how to test sign-in against a real account,
and how to run the test suite are documented in [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT, see [LICENSE](LICENSE).
