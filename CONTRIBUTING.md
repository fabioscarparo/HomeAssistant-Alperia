# Contributing

How the integration works inside, how to check it against a real account, and
how to run the tests. For installing and using it, see the [README](README.md).

## Architecture

```text
Alperia Portal OAuth API (api.py)
        ↓ JWT access + refresh token
Supplies, Invoices & Notifications (api.py)
        ↓ latest invoice PDF + Excel detail (cached in .storage)
Pure-Python XLSX & PDF parsers (parsers.py)
        ↓ aggregated per supply
Coordinator (coordinator.py)
        ├── Sensors, Binary Sensors, Button, Calendar
        ├── Anonymized Diagnostics (diagnostics.py)
        └── Built-in Lovelace card (lovelace_card.py -> frontend/alperia-card.js)
```

### Login & Token Lifecycle

The portal (`https://customer.alperia.eu/`) talks to
`https://alp-ml-portali-prod.skylabs.work`. `api.py` authenticates with
`POST /api/privatearea/oauth/login` (`{"Username", "Password"}`), receiving a
JWT `accessToken` (~1 hour TTL) and a `refreshToken`.

Tokens stay in memory only. Before expiry (or on HTTP 401), `AlperiaApiClient`
calls `POST /api/privatearea/oauth/refresh` under an `asyncio.Lock`. If the
refresh token is rejected, it falls back to a credential login; invalid
credentials raise `AlperiaAuthError`, which triggers Home Assistant's native
re-authentication flow.

### API Endpoints Used (Read-Only)

- `GET /api/privatearea/user/info` - user account and linked `customerCode`s
- `GET /api/privatearea/servicemanagement/supplies/{customerCode}/search` - active and historical supplies (POD, power limits, voltage, meter type, offer, SDD/billing profile)
- `POST /api/privatearea/invoice/search` - paginated invoice list with amounts, dates, payment status, and file IDs
- `POST /api/privatearea/invoice/download/{customerCode}/detail` - base64 Excel (`.xlsx`) with `Testata Fattura` and itemized `Righe Fattura`
- `GET /api/privatearea/file/download/{invoiceFileId}` - base64 invoice PDF
- `GET /api/privatearea/notification/list` - unread notification count and latest events
- `POST /api/privatearea/servicemanagement/requests/search` - optional service requests (degrades gracefully on 404/204)

### Document Parsers & Caching

Alperia's retail portal currently hides the interactive consumption tab for
residential accounts (`RetailConsumiProvider enabled: false`), while every
official bill PDF and Excel detail contains complete consumption, tariff, and
meter data.

`parsers.py` uses only the Python standard library (`zipfile`, `xml.etree.ElementTree`,
`zlib`, `re`) and executes inside `hass.async_add_executor_job`:

- **Excel (`.xlsx`)**: extracts exact per-item unit prices (`ENERGIA_QE`,
  `PERDITE_QE`, `CVS_EE_QF`, `OPZTAR_*`, `ASOS_QE`, `ERAREE_QE`, etc.), fixed
  vs. variable costs, taxable/VAT amounts, and non-taxable items (Canone TV).
- **PDF**: decompresses FlateDecode streams and uses PDF text-matrix (`Tm`/`Td`)
  coordinates to align the ARERA *Scontrino dell'energia*, *Box dell'offerta*,
  F1/F2/F3 consumption, `PMax (kW)`, 2G meter readings, and the 12-month
  historical bar-table accurately even when a band cell is blank (0 kWh).

Parsed results (stripped of PII) are persisted in `.storage/alperia_doc_cache_<entry_id>`
keyed by `invoiceCode` (bounded to 24 invoices), so documents are downloaded
once per new bill.

## Checking against a real account

```bash
python3 -m venv .venv
.venv/bin/pip install aiohttp
.venv/bin/python scripts/verifica_accesso.py
```

The script asks for email and password, signs in like the integration, and
prints supplies, invoices, notifications, and parsed Excel/PDF data.
With `--salva` it writes raw responses to `verifica_<customerCode>.json`:
they contain personal data - never commit or share them.

## Development & Tests

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements_test.txt ruff
.venv/bin/python -m pytest
.venv/bin/ruff check custom_components tests scripts
```

Standard-library tests also run with no extra packages:

```bash
python3 -m unittest discover -s tests -v
```
