"""Diagnostics for Alperia bug reports.

Safe to attach to a public GitHub issue: credentials, emails, addresses and
notification bodies are redacted; customer, supply, contract, POD, meter,
invoice and file identifiers are consistently anonymized as CLIENTE_1,
FORNITURA_1, CONTRATTO_1, POD_1, CONTATORE_1, BOLLETTA_1, FILE_1...
"""

from __future__ import annotations

import re
from dataclasses import asdict
from datetime import date
from typing import Any

from homeassistant.components.diagnostics import async_redact_data
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import CONF_PASSWORD, CONF_USERNAME
from homeassistant.const import __version__ as HA_VERSION
from homeassistant.core import HomeAssistant
from homeassistant.loader import async_get_integration

from .const import DOMAIN

TO_REDACT = {
    CONF_USERNAME,
    CONF_PASSWORD,
    "email",
    "fiscalCode",
    "fiscal_code",
    "iban",
    "mobile",
    "phone",
    "address",
    "supplyAddress",
    "legalAddress",
    "related_entity_code",
}


def _add_replacement(replacements: dict[str, str], code: Any, label: str) -> None:
    if not code:
        return
    text = str(code).strip()
    if not text:
        return
    replacements.setdefault(text, label)
    slug = re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")
    if slug and slug != text:
        replacements.setdefault(slug, label.lower())


def _serialize(value: Any) -> Any:
    """Convert dates and nested dataclasses into JSON-safe structures."""
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, dict):
        return {k: _serialize(v) for k, v in value.items()}
    if isinstance(value, list | tuple):
        return [_serialize(v) for v in value]
    return value


def _anonymize(value: Any, pairs: list[tuple[str, str]]) -> Any:
    """Replace sensitive codes in both dict keys and string values, longest first."""
    if isinstance(value, dict):
        return {_anonymize(k, pairs): _anonymize(v, pairs) for k, v in value.items()}
    if isinstance(value, list | tuple):
        return [_anonymize(v, pairs) for v in value]
    if isinstance(value, str):
        for secret, placeholder in pairs:
            value = value.replace(secret, placeholder)
    return value


async def async_get_config_entry_diagnostics(
    hass: HomeAssistant, entry: ConfigEntry
) -> dict[str, Any]:
    """Return anonymized diagnostics for a config entry."""
    integration = await async_get_integration(hass, DOMAIN)
    coordinator = getattr(entry, "runtime_data", None)

    diagnostics: dict[str, Any] = {
        "integration_version": str(integration.version),
        "home_assistant_version": HA_VERSION,
        "language": hass.config.language,
        "time_zone": hass.config.time_zone,
        "entry": {
            "state": entry.state.value,
            "data": async_redact_data(dict(entry.data), TO_REDACT),
            "options": dict(entry.options),
        },
    }

    replacements: dict[str, str] = {}
    if username := entry.data.get(CONF_USERNAME):
        _add_replacement(replacements, username, "EMAIL")
    if customer_code := entry.data.get("customer_code"):
        _add_replacement(replacements, customer_code, "CLIENTE_1")

    if coordinator is not None and coordinator.data is not None:
        data = coordinator.data
        _add_replacement(replacements, data.customer_code, "CLIENTE_1")

        bill_counter = 1
        file_counter = 1
        for idx, supply in enumerate(data.supplies.values(), start=1):
            _add_replacement(replacements, supply.supply_code, f"FORNITURA_{idx}")
            _add_replacement(replacements, supply.contract_code, f"CONTRATTO_{idx}")
            _add_replacement(replacements, supply.pod, f"POD_{idx}")
            if serial := supply.latest_doc.get("meter_serial"):
                _add_replacement(replacements, serial, f"CONTATORE_{idx}")
            for inv in supply.invoices:
                if (doc_num := inv.get("document_number")) and str(doc_num) not in replacements:
                    _add_replacement(replacements, doc_num, f"BOLLETTA_{bill_counter}")
                    bill_counter += 1
                if (inv_code := inv.get("invoice_code")) and str(inv_code) not in replacements:
                    _add_replacement(replacements, inv_code, f"BOLLETTA_COD_{bill_counter}")
                if (fid := inv.get("invoice_file_id")) and str(fid) not in replacements:
                    _add_replacement(replacements, fid, f"FILE_{file_counter}")
                    file_counter += 1

        # Service requests are raw portal answers and can hold names, contacts and
        # free text: export only how many there are.
        snapshot = asdict(data)
        snapshot["open_requests_count"] = len(snapshot.pop("open_requests"))

        diagnostics["coordinator"] = {
            "last_update_success": coordinator.last_update_success,
            "update_interval": str(coordinator.update_interval),
            "data": async_redact_data(_serialize(snapshot), TO_REDACT),
        }

    pairs = sorted(replacements.items(), key=lambda item: len(item[0]), reverse=True)
    return _anonymize(diagnostics, pairs)
