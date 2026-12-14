"""Alperia: electricity supply monitoring, bills, calendar and Lovelace card
from the Alperia Customer Portal (customer.alperia.eu)."""

from __future__ import annotations

import logging
import re
from pathlib import Path
from typing import Any

import voluptuous as vol
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import (
    HomeAssistant,
    ServiceCall,
    ServiceResponse,
    SupportsResponse,
)
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers.service import async_register_admin_service
from homeassistant.helpers.storage import Store
from homeassistant.helpers.typing import ConfigType

from .const import (
    DOMAIN,
    PLATFORMS,
    SERVICE_DOWNLOAD_INVOICE_PDF,
    SERVICE_REFRESH,
    STORAGE_KEY_PREFIX,
    STORAGE_VERSION,
)
from .coordinator import AlperiaDataUpdateCoordinator
from .lovelace_card import async_register_cards

_LOGGER = logging.getLogger(__name__)

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

type AlperiaConfigEntry = ConfigEntry[AlperiaDataUpdateCoordinator]

_SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9_-]+")

_REFRESH_SCHEMA = vol.Schema(
    {
        vol.Optional("device_id"): cv.string,
    }
)

_DOWNLOAD_PDF_SCHEMA = vol.Schema(
    {
        vol.Optional("device_id"): cv.string,
        vol.Optional("document_number"): cv.string,
        vol.Optional("output_path"): cv.string,
    }
)


def _resolve_target_pdf_path(
    hass: HomeAssistant,
    document_number: str,
    custom_path: str | None,
) -> Path | None:
    """Resolve and validate PDF destination path (runs inside executor).

    Defaults to `<media_dir>/alperia/bolletta_<document_number>.pdf`, outside
    `www` (which Home Assistant serves at `/local/` without sign-in).
    Custom paths are relative to the media folder when not absolute, must end
    with `.pdf`, must never resolve inside `www`, and must be inside an
    allowlisted folder.
    """
    media_dirs = hass.config.media_dirs or {}
    media_root = Path(
        media_dirs.get("local")
        or next(iter(media_dirs.values()), None)
        or hass.config.path("media")
    )

    if custom_path:
        candidate = Path(custom_path)
        target = candidate if candidate.is_absolute() else media_root / candidate
    else:
        safe_num = _SAFE_FILENAME_RE.sub("_", document_number).strip("_") or "invoice"
        target = media_root / DOMAIN / f"bolletta_{safe_num}.pdf"

    try:
        resolved = target.resolve()
        www_dir = Path(hass.config.path("www")).resolve()
    except (OSError, RuntimeError):
        return None

    if resolved.suffix.lower() != ".pdf" or resolved.is_relative_to(www_dir):
        return None

    allowed = hass.config.is_allowed_path(str(resolved))
    if not allowed:
        for allowed_dir in hass.config.allowlist_external_dirs:
            try:
                if resolved.is_relative_to(Path(allowed_dir).resolve()):
                    allowed = True
                    break
            except (OSError, RuntimeError):
                continue
        if not allowed:
            # Also permit configured media directories directly
            for mdir in media_dirs.values():
                try:
                    if resolved.is_relative_to(Path(mdir).resolve()):
                        allowed = True
                        break
                except (OSError, RuntimeError):
                    continue

    return resolved if allowed else None


def _write_bytes_to_path(target_path: Path, content: bytes) -> None:
    """Write binary content to disk (called inside executor)."""
    target_path.parent.mkdir(parents=True, exist_ok=True)
    target_path.write_bytes(content)


def _loaded_coordinators(hass: HomeAssistant) -> list[AlperiaDataUpdateCoordinator]:
    """Return all currently loaded Alperia coordinators."""
    return [
        entry.runtime_data
        for entry in hass.config_entries.async_loaded_entries(DOMAIN)
        if isinstance(getattr(entry, "runtime_data", None), AlperiaDataUpdateCoordinator)
    ]


def _resolve_supply_from_device(
    hass: HomeAssistant,
    coordinators: list[AlperiaDataUpdateCoordinator],
    device_id: str | None,
) -> tuple[AlperiaDataUpdateCoordinator, str | None]:
    """Resolve (coordinator, supply_code) from optional device_id."""
    if not coordinators:
        raise ServiceValidationError("No active Alperia integration entry found.")

    if device_id:
        device = dr.async_get(hass).async_get(device_id)
        if device is not None:
            for domain, ident in device.identifiers:
                if domain == DOMAIN and "_" in str(ident):
                    cust_code, sup_code = str(ident).split("_", 1)
                    for coord in coordinators:
                        if coord.customer_code == cust_code:
                            return coord, sup_code
        raise ServiceValidationError(f"Alperia device '{device_id}' was not found.")

    return coordinators[0], None


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Serve the Lovelace card and register admin-only Alperia actions."""
    await async_register_cards(hass)

    async def handle_refresh(call: ServiceCall) -> ServiceResponse:
        coordinators = _loaded_coordinators(hass)
        if not coordinators:
            raise ServiceValidationError("No active Alperia integration entry found.")
        device_id = call.data.get("device_id")
        if device_id:
            coord, _ = _resolve_supply_from_device(hass, coordinators, device_id)
            targets = [coord]
        else:
            targets = coordinators

        for coord in targets:
            await coord.async_request_refresh()
        return {"refreshed": len(targets)} if call.return_response else None

    async def handle_download_invoice_pdf(call: ServiceCall) -> ServiceResponse:
        coordinators = _loaded_coordinators(hass)
        coord, supply_code = _resolve_supply_from_device(
            hass, coordinators, call.data.get("device_id")
        )
        doc_number = (call.data.get("document_number") or "").strip() or None
        custom_path = (call.data.get("output_path") or "").strip() or None

        if not coord.data or not coord.data.supplies:
            raise ServiceValidationError("No Alperia supply data available yet.")

        candidate_supplies = (
            [coord.data.supplies[supply_code]]
            if supply_code and supply_code in coord.data.supplies
            else list(coord.data.supplies.values())
        )

        target_inv: dict[str, Any] | None = None
        for sup in candidate_supplies:
            if doc_number:
                found = next(
                    (inv for inv in sup.invoices if inv.get("document_number") == doc_number),
                    None,
                )
                if found:
                    target_inv = found
                    break
            elif sup.latest_invoice:
                target_inv = sup.latest_invoice
                break

        if not target_inv or not target_inv.get("invoice_file_id"):
            raise ServiceValidationError("Requested invoice PDF was not found.")

        resolved_doc = str(target_inv.get("document_number") or "invoice")
        target_path = await hass.async_add_executor_job(
            _resolve_target_pdf_path, hass, resolved_doc, custom_path
        )
        if target_path is None:
            raise ServiceValidationError(
                "Invalid PDF destination path. Path must be a .pdf inside the media folder "
                "or allowlist_external_dirs, and never inside www."
            )

        try:
            _, pdf_bytes = await coord.api.async_download_file(
                str(target_inv["invoice_file_id"])
            )
        except Exception as err:  # noqa: BLE001
            raise HomeAssistantError(f"Failed to download Alperia invoice PDF: {err}") from err

        await hass.async_add_executor_job(_write_bytes_to_path, target_path, pdf_bytes)
        _LOGGER.info("Saved Alperia invoice PDF %s to %s", resolved_doc, target_path)

        result = {
            "document_number": resolved_doc,
            "path": str(target_path),
            "size": len(pdf_bytes),
        }
        return result if call.return_response else None

    # Admin-only actions (automations and scripts run without a user and keep working)
    async_register_admin_service(
        hass,
        DOMAIN,
        SERVICE_REFRESH,
        handle_refresh,
        schema=_REFRESH_SCHEMA,
        supports_response=SupportsResponse.OPTIONAL,
    )
    async_register_admin_service(
        hass,
        DOMAIN,
        SERVICE_DOWNLOAD_INVOICE_PDF,
        handle_download_invoice_pdf,
        schema=_DOWNLOAD_PDF_SCHEMA,
        supports_response=SupportsResponse.OPTIONAL,
    )
    return True


async def _async_update_listener(hass: HomeAssistant, entry: AlperiaConfigEntry) -> None:
    """Reload entry when options change."""
    await hass.config_entries.async_reload(entry.entry_id)


async def async_setup_entry(hass: HomeAssistant, entry: AlperiaConfigEntry) -> bool:
    """Set up Alperia from a config entry."""
    await async_register_cards(hass)

    coordinator = AlperiaDataUpdateCoordinator(hass, entry)
    await coordinator.async_config_entry_first_refresh()

    entry.runtime_data = coordinator
    entry.async_on_unload(entry.add_update_listener(_async_update_listener))

    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: AlperiaConfigEntry) -> bool:
    """Unload a config entry."""
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)


async def async_remove_entry(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Remove stored document cache when the integration entry is deleted."""
    await Store(
        hass, STORAGE_VERSION, f"{STORAGE_KEY_PREFIX}_{entry.entry_id}"
    ).async_remove()
