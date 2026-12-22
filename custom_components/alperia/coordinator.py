"""DataUpdateCoordinator for the Alperia integration."""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import CONF_PASSWORD, CONF_USERNAME
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryAuthFailed
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.storage import Store
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed

from .api import (
    AlperiaApiClient,
    AlperiaApiError,
    AlperiaAuthError,
    AlperiaConnectionError,
)
from .const import (
    CONF_CUSTOMER_CODE,
    CONF_INVOICE_LIMIT,
    CONF_PARSE_DOCUMENTS,
    CONF_SCAN_INTERVAL,
    DEFAULT_INVOICE_LIMIT,
    DEFAULT_PARSE_DOCUMENTS,
    DEFAULT_SCAN_INTERVAL_HOURS,
    DOMAIN,
    OFFER_EXPIRY_WARNING_DAYS,
    STORAGE_KEY_PREFIX,
    STORAGE_VERSION,
    SUPPLY_TYPE_POWER,
)
from .parsers import (
    months_covered,
    months_in_days,
    parse_invoice_detail_xlsx,
    parse_invoice_pdf,
)

_LOGGER = logging.getLogger(__name__)

_MAX_CACHED_INVOICES = 24
# Bump when parsers.py changes extracted fields so cached documents parsed by
# an older version are downloaded and parsed again automatically.
_PARSER_VERSION = 3


def _months_in_period(start: date | None, end: date | None) -> int | None:
    """Return months spanned by a billing period (1 monthly, 2 bimonthly, etc.)."""
    if start is None or end is None or end < start:
        return None
    return months_in_days((end - start).days + 1)


def _average_monthly_spend(invoices: list[dict[str, Any]], spend: float | None) -> float | None:
    """Divide the spend by the months the bills cover, not by the bill count.

    Each month counts once, so a credit note and the reissued bill for the same
    period do not lower the average.
    """
    if spend is None:
        return None
    periods: list[tuple[str, str]] = []
    undated = 0
    for inv in invoices:
        start = _parse_iso_date(inv.get("period_start"))
        end = _parse_iso_date(inv.get("period_end"))
        if start and end and end >= start:
            periods.append((start.isoformat(), end.isoformat()))
        elif float(inv["amount"]) > 0:
            undated += 1
    months = months_covered(periods) + undated
    return round(spend / months, 2) if months else None


def _bill_amounts_by_month(invoices: list[dict[str, Any]]) -> dict[tuple[int, int], float]:
    """Map (year, month) to the amount of the bill covering it, newest bill first."""
    amounts: dict[tuple[int, int], float] = {}
    dated = [
        (_parse_iso_date(inv.get("period_start")), end, float(inv["amount"]))
        for inv in invoices
        if (end := _parse_iso_date(inv.get("period_end"))) and inv.get("amount") is not None
    ]
    for _start, end, amount in dated:
        amounts.setdefault((end.year, end.month), amount)
    # Then the earlier months of bills that cover more than one
    for start, end, amount in dated:
        if start is None:
            continue
        year, month = start.year, start.month
        while (year, month) < (end.year, end.month):
            amounts.setdefault((year, month), amount)
            year, month = (year + 1, 1) if month == 12 else (year, month + 1)
    return amounts


def _parse_iso_date(value: str | None) -> date | None:
    """Parse an ISO 8601 date or datetime string into a date object."""
    if not value:
        return None
    raw = str(value).strip()
    if raw.startswith("9999-"):
        return None
    try:
        return date.fromisoformat(raw[:10])
    except ValueError:
        return None


def _normalize_supply_state(state: str | None) -> str | None:
    """Normalize Alperia supplyState to Home Assistant enum key."""
    if not state:
        return None
    mapping = {
        "active": "active",
        "underprocessing": "under_processing",
        "under_processing": "under_processing",
        "ceased": "ceased",
        "canceled": "canceled",
        "cancelled": "canceled",
    }
    return mapping.get(state.strip().lower(), state.strip().lower())


def _invoice_status(inv: dict[str, Any]) -> str:
    """Return normalized invoice status: paid, overdue, or unpaid."""
    if inv.get("isPaid"):
        return "paid"
    if inv.get("isExpired"):
        return "overdue"
    return "unpaid"


def _supply_pod(supply: dict[str, Any]) -> str:
    """Return the POD (power) or PDR (gas) of a raw supply, or an empty string."""
    power = supply.get("power") if isinstance(supply.get("power"), dict) else {}
    gas = supply.get("gas") if isinstance(supply.get("gas"), dict) else {}
    return str(power.get("pointOfDelivery") or gas.get("redeliveryPoint") or "").strip()


def _build_pod_fallback_owners(supplies_raw: list[dict[str, Any]]) -> dict[str, str]:
    """Map each uppercase POD/PDR to the preferred supplyCode for fallback matching.

    When multiple supplies share the same POD/PDR (e.g. an old ceased supply and
    a new active supply), prefer the active one and then the latest activation date
    so unmatched historical invoices are not duplicated onto ceased supplies.
    """
    best: dict[str, tuple[int, str, str]] = {}
    for sup in supplies_raw:
        sup_code = str(sup.get("supplyCode") or "")
        pod = _supply_pod(sup).upper()
        if not sup_code or not pod:
            continue
        state = _normalize_supply_state(sup.get("supplyState"))
        rank = 2 if state == "active" else (1 if state == "under_processing" else 0)
        act = str(sup.get("activationDate") or sup.get("startDate") or "")[:10]
        candidate = (rank, act, sup_code)
        if pod not in best or candidate > best[pod]:
            best[pod] = candidate
    return {pod: entry[2] for pod, entry in best.items()}


def _invoice_matches_supply(
    inv: dict[str, Any],
    supply_code: str,
    supply_type: str,
    total_same_type: int,
    pod: str = "",
    known_codes: frozenset[str] = frozenset(),
    allow_pod_fallback: bool = True,
) -> bool:
    """Determine whether an invoice belongs to a given supply."""
    supplies = inv.get("supplies")
    if isinstance(supplies, list) and supplies:
        for sup in supplies:
            if isinstance(sup, dict) and str(sup.get("supplyCode") or "") == supply_code:
                return True
        # Alperia re-codes a supply when a contract moves to its new system
        # (e.g. "ASN-0000xxxx" -> numeric code): invoices keep the old supplyCode,
        # which no current supply lists. Fall back to POD/PDR when the invoice's
        # supplyCode does not belong to any other known supply.
        if pod and allow_pod_fallback:
            for sup in supplies:
                if not isinstance(sup, dict):
                    continue
                if str(sup.get("supplyCode") or "") in known_codes:
                    continue
                inv_pod = str(
                    sup.get("pointOfDelivery") or sup.get("redeliveryPoint") or ""
                ).strip()
                if inv_pod and inv_pod.upper() == pod.upper():
                    return True
        return False
    # Fallback when invoice doesn't list supplies explicitly and there's only one supply of that type
    inv_type = str(inv.get("serviceType") or "")
    return total_same_type == 1 and inv_type.lower() == supply_type.lower()


def _sanitize_invoice_summary(inv: dict[str, Any]) -> dict[str, Any]:
    """Return a clean, PII-free summary dict for an invoice."""
    return {
        "invoice_id": inv.get("invoiceId"),
        "invoice_code": inv.get("invoiceCode"),
        "document_number": inv.get("documentNumber"),
        "invoice_type": inv.get("invoiceType"),
        "document_date": (inv.get("documentDate") or "")[:10] or None,
        "period_start": (inv.get("startDate") or "")[:10] or None,
        "period_end": (inv.get("endDate") or "")[:10] or None,
        "due_date": (inv.get("dueDate") or "")[:10] or None,
        "payment_date": (inv.get("paymentDate") or "")[:10] or None,
        "amount": inv.get("amount"),
        "balance": inv.get("balance"),
        "due_amount": inv.get("dueAmount"),
        "is_paid": bool(inv.get("isPaid")),
        "is_expired": bool(inv.get("isExpired")),
        "is_payable": bool(inv.get("isPayable")),
        "sdd": bool(inv.get("sdd")),
        "status": _invoice_status(inv),
        "payment_block_reason": inv.get("paymentBlockReason"),
        "invoice_file_id": inv.get("invoiceFileId"),
    }


def build_supply_data(
    supply: dict[str, Any],
    all_invoices: list[dict[str, Any]],
    doc_cache: dict[str, dict[str, Any]],
    total_same_type: int,
    today: date | None = None,
    known_codes: frozenset[str] = frozenset(),
    allow_pod_fallback: bool = True,
) -> AlperiaSupplyData:
    """Aggregate raw supply JSON, invoices, and parsed document details into AlperiaSupplyData."""
    ref_today = today or datetime.now(UTC).date()
    supply_code = str(supply.get("supplyCode") or "")
    supply_type = str(supply.get("supplyType") or SUPPLY_TYPE_POWER)
    power = supply.get("power") if isinstance(supply.get("power"), dict) else {}
    gas = supply.get("gas") if isinstance(supply.get("gas"), dict) else {}
    contract = supply.get("contract") if isinstance(supply.get("contract"), dict) else {}
    offer = contract.get("offer") if isinstance(contract.get("offer"), dict) else {}
    billing = supply.get("billingProfile") if isinstance(supply.get("billingProfile"), dict) else {}

    pod = str(
        power.get("pointOfDelivery")
        or gas.get("redeliveryPoint")
        or supply_code
    )

    # Filter & sort invoices belonging to this supply (newest billing period first)
    raw_pod = _supply_pod(supply)
    matching = [
        inv
        for inv in all_invoices
        if _invoice_matches_supply(
            inv,
            supply_code,
            supply_type,
            total_same_type,
            raw_pod,
            known_codes,
            allow_pod_fallback=allow_pod_fallback,
        )
    ]
    matching.sort(
        key=lambda inv: (
            (inv.get("endDate") or "")[:10],
            (inv.get("documentDate") or "")[:10],
        ),
        reverse=True,
    )

    summaries = [_sanitize_invoice_summary(inv) for inv in matching]
    latest_inv = summaries[0] if summaries else None
    unpaid = [inv for inv in summaries if not inv["is_paid"]]
    overdue = [inv for inv in unpaid if inv["is_expired"]]
    unpaid_balance = round(
        sum(float(inv["balance"] if inv["balance"] is not None else inv["amount"] or 0.0) for inv in unpaid),
        2,
    )

    # Next due date: earliest due date among unpaid bills, else latest invoice's future due date
    next_due_date: date | None = None
    unpaid_due_dates = sorted(
        d for inv in unpaid if (d := _parse_iso_date(inv.get("due_date"))) is not None
    )
    if unpaid_due_dates:
        next_due_date = unpaid_due_dates[0]
    elif latest_inv:
        next_due_date = _parse_iso_date(latest_inv.get("due_date"))

    # Last 12 months spend & average
    cutoff_12m = ref_today - timedelta(days=366)
    recent_12m = [
        inv
        for inv in summaries
        if (d := _parse_iso_date(inv.get("period_end") or inv.get("document_date"))) is not None
        and d >= cutoff_12m
        and inv.get("amount") is not None
    ]
    yearly_spend = round(sum(float(inv["amount"]) for inv in recent_12m), 2) if recent_12m else None
    average_monthly_bill = _average_monthly_spend(recent_12m, yearly_spend)

    # Merge parsed XLSX + PDF data for the latest invoice (if available in cache)
    latest_doc: dict[str, Any] = {}
    if latest_inv and latest_inv.get("invoice_code") in doc_cache:
        cached = doc_cache[latest_inv["invoice_code"]]
        xlsx_data = cached.get("xlsx") or {}
        pdf_data = cached.get("pdf") or {}
        scontrino = pdf_data.get("scontrino") or {}
        offer_box = pdf_data.get("offer_box") or {}
        cons_detail = pdf_data.get("consumption_detail") or {}
        meter_readings = pdf_data.get("meter_readings") or {}
        xlsx_breakdown = xlsx_data.get("breakdown") or {}
        xlsx_header = xlsx_data.get("header") or {}

        billed_kwh = (
            pdf_data.get("actual_consumption_kwh")
            if pdf_data.get("actual_consumption_kwh") is not None
            else xlsx_data.get("billed_kwh")
        )
        canone_tv = (
            scontrino.get("canone_tv")
            if scontrino.get("canone_tv") is not None
            else xlsx_data.get("other_charges_cost")
        )
        quota_fissa = (
            scontrino.get("quota_fissa_amount")
            if scontrino.get("quota_fissa_amount") is not None
            else xlsx_breakdown.get("quota_fissa")
        )
        quota_potenza = (
            scontrino.get("quota_potenza_amount")
            if scontrino.get("quota_potenza_amount") is not None
            else xlsx_breakdown.get("quota_potenza")
        )
        # quota_fissa / quota_potenza are totals across all months covered by the bill.
        # Trust the period of the invoice first: its lines can also list adjustments
        # for older months.
        bill_months = int(
            _months_in_period(
                _parse_iso_date(latest_inv.get("period_start")),
                _parse_iso_date(latest_inv.get("period_end")),
            )
            or xlsx_data.get("months_billed")
            or 1
        )
        fixed_monthly_cost = (
            round(
                (float(quota_fissa or 0.0) + float(quota_potenza or 0.0)) / bill_months, 2
            )
            if (quota_fissa is not None or quota_potenza is not None)
            else xlsx_data.get("fixed_monthly_cost")
        )

        # Effective all-in cost per kWh (excluding Canone TV)
        effective_kwh_cost = xlsx_data.get("effective_unit_cost_all_in")
        if effective_kwh_cost is None and scontrino.get("totale_bolletta") and billed_kwh:
            effective_kwh_cost = round(float(scontrino["totale_bolletta"]) / float(billed_kwh), 4)

        # Enrich PDF monthly history with calendar year and matched invoice amounts
        amount_by_ym = _bill_amounts_by_month(summaries)

        raw_history = list(pdf_data.get("monthly_history") or [])
        anchor_end = _parse_iso_date(latest_inv.get("period_end")) if latest_inv else None
        anchor_date = anchor_end or ref_today
        years: list[int | None] = [None] * len(raw_history)
        if raw_history:
            cur_year = anchor_date.year
            prev_m: int | None = None
            for idx in range(len(raw_history) - 1, -1, -1):
                m_num = raw_history[idx].get("month_num")
                if not isinstance(m_num, int) or not (1 <= m_num <= 12):
                    continue
                if prev_m is None:
                    if m_num > anchor_date.month:
                        cur_year -= 1
                elif m_num > prev_m:
                    cur_year -= 1
                years[idx] = cur_year
                prev_m = m_num

        monthly_history: list[dict[str, Any]] = []
        for idx, item in enumerate(raw_history):
            enriched = dict(item)
            m_num = item.get("month_num")
            yr = years[idx]
            if yr is not None:
                enriched["year"] = yr
            if yr is not None and isinstance(m_num, int) and (yr, m_num) in amount_by_ym:
                enriched["bill_amount"] = amount_by_ym[(yr, m_num)]
            monthly_history.append(enriched)

        conditions_expiry = _parse_iso_date(offer_box.get("conditions_expiry_date"))
        # A bill whose period ends before the active contract started describes
        # the previous offer: do not report its expiry or offer box as current.
        activation = _parse_iso_date(supply.get("activationDate") or supply.get("startDate"))
        bill_end = _parse_iso_date(latest_inv.get("period_end"))
        from_previous_contract = bool(activation and bill_end and bill_end < activation)
        if from_previous_contract:
            conditions_expiry = None
        days_to_expiry = (
            (conditions_expiry - ref_today).days if conditions_expiry is not None else None
        )

        latest_doc = {
            "energy_unit_price": xlsx_data.get("energy_unit_price"),
            "energy_unit_prices_by_band": xlsx_data.get("energy_unit_prices_by_band") or {},
            "effective_kwh_cost": effective_kwh_cost,
            "quota_consumi_unit_price": scontrino.get("quota_consumi_unit_price")
            or xlsx_data.get("effective_variable_unit_cost"),
            "fixed_monthly_cost": fixed_monthly_cost,
            "quota_fissa": quota_fissa,
            "quota_potenza": quota_potenza,
            "quota_consumi_amount": scontrino.get("quota_consumi_amount")
            or xlsx_breakdown.get("quota_variabile"),
            "totale_bolletta": scontrino.get("totale_bolletta"),
            "canone_tv": canone_tv,
            "taxable_amount": xlsx_header.get("taxable_amount"),
            "vat_amount": xlsx_header.get("vat_amount"),
            "accise_iva_amount": scontrino.get("accise_iva_amount"),
            "billed_kwh": billed_kwh,
            "estimated_kwh": pdf_data.get("estimated_consumption_kwh"),
            "network_losses_kwh": xlsx_data.get("network_losses_kwh"),
            "reading_type": cons_detail.get("reading_type") or meter_readings.get("last_reading_type"),
            "consumption_f1_kwh": cons_detail.get("consumption_f1_kwh"),
            "consumption_f2_kwh": cons_detail.get("consumption_f2_kwh"),
            "consumption_f3_kwh": cons_detail.get("consumption_f3_kwh"),
            "consumption_peak_kwh": cons_detail.get("consumption_peak_kwh"),
            "consumption_offpeak_kwh": cons_detail.get("consumption_offpeak_kwh"),
            "max_power_drawn_kw": cons_detail.get("max_power_drawn_kw"),
            "annual_consumption_updated_kwh": pdf_data.get("annual_consumption_updated_kwh"),
            "annual_consumption_period": pdf_data.get("annual_consumption_period"),
            "meter_serial": meter_readings.get("meter_serial"),
            "last_reading_date": meter_readings.get("last_reading_date"),
            "last_reading_type": meter_readings.get("last_reading_type"),
            "meter_reading_total_kwh": meter_readings.get("meter_reading_total_kwh"),
            "meter_reading_f1_kwh": meter_readings.get("meter_reading_f1_kwh"),
            "meter_reading_f2_kwh": meter_readings.get("meter_reading_f2_kwh"),
            "meter_reading_f3_kwh": meter_readings.get("meter_reading_f3_kwh"),
            "monthly_history": monthly_history,
            "percentages": pdf_data.get("percentages") or {},
            "breakdown": xlsx_breakdown,
            "line_items": xlsx_data.get("line_items") or [],
            "scontrino": scontrino,
            # Keep previous contract's offer box separate so it is not shown as active.
            "offer_box": {} if from_previous_contract else offer_box,
            "previous_offer_box": offer_box if from_previous_contract else {},
            "conditions_expiry_date": conditions_expiry,
            "days_to_offer_expiry": days_to_expiry,
            "months_billed": bill_months,
            "from_previous_contract": from_previous_contract,
            "consumption_periods": cons_detail.get("periods") or [],
            "payment_situation": pdf_data.get("payment_situation"),
            "emergency_phone": pdf_data.get("emergency_phone"),
        }

    committed_power = power.get("committedPower")
    available_power = power.get("availablePower")
    max_power = latest_doc.get("max_power_drawn_kw")
    power_utilization_pct = (
        round((float(max_power) / float(committed_power)) * 100.0, 1)
        if max_power is not None and committed_power and float(committed_power) > 0
        else None
    )

    payment_types = billing.get("paymentTypes") or []
    sdd_active = any(str(p).upper() == "SDD" for p in payment_types) or bool(
        latest_inv and latest_inv.get("sdd")
    )

    offer_expiry_date: date | None = latest_doc.get("conditions_expiry_date")
    days_to_expiry_val: int | None = latest_doc.get("days_to_offer_expiry")
    offer_expiring_soon = (
        days_to_expiry_val is not None and days_to_expiry_val <= OFFER_EXPIRY_WARNING_DAYS
    )

    # totalCount is customer-wide, not per supply: use it only when every invoice
    # belongs to this supply, otherwise count the matched ones.
    invoice_count = len(summaries)
    if matching and len(known_codes) <= 1 and len(matching) == len(all_invoices):
        invoice_count = max(invoice_count, int(matching[0].get("totalCount") or 0))

    return AlperiaSupplyData(
        supply_code=supply_code,
        supply_type=supply_type,
        supply_state=_normalize_supply_state(supply.get("supplyState")),
        pod=pod,
        contract_code=str(contract.get("contractCode") or ""),
        offer_name=str(offer.get("name") or "") or None,
        offer_code=str(offer.get("offerCode") or "") or None,
        external_offer_code=str(offer.get("externalOfferCode") or "") or None,
        committed_power_kw=float(committed_power) if committed_power is not None else None,
        available_power_kw=float(available_power) if available_power is not None else None,
        contract_yearly_consumption_kwh=(
            float(power["yearlyConsumption"])
            if power.get("yearlyConsumption") is not None
            else None
        ),
        voltage=str(power.get("voltage") or "") or None,
        meter_type=str(power.get("powerMeterType") or "") or None,
        three_phase=power.get("threePhase") if "threePhase" in power else None,
        billing_frequency=str(billing.get("billingFrequency") or "") or None,
        payment_types=[str(p) for p in payment_types],
        sdd_active=sdd_active,
        mailing_type=str(billing.get("mailingType") or "") or None,
        activation_date=(supply.get("activationDate") or supply.get("startDate") or "")[:10] or None,
        stipulated_at=(contract.get("stipulatedAt") or "")[:10] or None,
        distributor=str(supply.get("distributor") or "") or None,
        invoices=summaries,
        invoice_count=invoice_count,
        latest_invoice=latest_inv,
        unpaid_invoices=unpaid,
        overdue_invoices=overdue,
        unpaid_balance=unpaid_balance,
        next_due_date=next_due_date,
        yearly_spend=yearly_spend,
        average_monthly_bill=average_monthly_bill,
        latest_doc=latest_doc,
        power_utilization_pct=power_utilization_pct,
        offer_expiry_date=offer_expiry_date,
        offer_expiring_soon=offer_expiring_soon,
    )


@dataclass
class AlperiaSupplyData:
    """Aggregated data for a single Alperia electricity/gas supply."""

    supply_code: str
    supply_type: str
    supply_state: str | None
    pod: str
    contract_code: str
    offer_name: str | None
    offer_code: str | None
    external_offer_code: str | None
    committed_power_kw: float | None
    available_power_kw: float | None
    contract_yearly_consumption_kwh: float | None
    voltage: str | None
    meter_type: str | None
    three_phase: bool | None
    billing_frequency: str | None
    payment_types: list[str]
    sdd_active: bool
    mailing_type: str | None
    activation_date: str | None
    stipulated_at: str | None
    distributor: str | None
    invoices: list[dict[str, Any]]
    invoice_count: int
    latest_invoice: dict[str, Any] | None
    unpaid_invoices: list[dict[str, Any]]
    overdue_invoices: list[dict[str, Any]]
    unpaid_balance: float
    next_due_date: date | None
    yearly_spend: float | None
    average_monthly_bill: float | None
    latest_doc: dict[str, Any]
    power_utilization_pct: float | None
    offer_expiry_date: date | None
    offer_expiring_soon: bool


@dataclass
class AlperiaCoordinatorData:
    """Top-level coordinator snapshot for an Alperia customer account."""

    customer_code: str
    customer_segment: str | None
    supplies: dict[str, AlperiaSupplyData] = field(default_factory=dict)
    unread_notifications: int = 0
    total_notifications: int = 0
    notifications: list[dict[str, Any]] = field(default_factory=list)
    open_requests: list[dict[str, Any]] = field(default_factory=list)
    last_sync_utc: str = ""


class AlperiaDataUpdateCoordinator(DataUpdateCoordinator[AlperiaCoordinatorData]):
    """Coordinator managing Alperia API polling and cached invoice document parsing."""

    config_entry: ConfigEntry

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry) -> None:
        """Initialize the Alperia coordinator."""
        scan_hours = int(
            entry.options.get(CONF_SCAN_INTERVAL, DEFAULT_SCAN_INTERVAL_HOURS)
        )
        super().__init__(
            hass,
            _LOGGER,
            name=f"{DOMAIN}_{entry.data[CONF_CUSTOMER_CODE]}",
            update_interval=timedelta(hours=max(1, scan_hours)),
            config_entry=entry,
        )
        self.customer_code: str = str(entry.data[CONF_CUSTOMER_CODE])
        self.invoice_limit: int = int(
            entry.options.get(CONF_INVOICE_LIMIT, DEFAULT_INVOICE_LIMIT)
        )
        self.parse_documents: bool = bool(
            entry.options.get(CONF_PARSE_DOCUMENTS, DEFAULT_PARSE_DOCUMENTS)
        )
        session = async_get_clientsession(hass)
        self.api = AlperiaApiClient(
            username=entry.data[CONF_USERNAME],
            password=entry.data[CONF_PASSWORD],
            session=session,
            language=hass.config.language or "it-IT",
        )
        self._store: Store[dict[str, Any]] = Store(
            hass,
            STORAGE_VERSION,
            f"{STORAGE_KEY_PREFIX}_{entry.entry_id}",
        )
        self._doc_cache: dict[str, dict[str, Any]] = {}
        self._cache_loaded = False

    async def _async_load_cache(self) -> None:
        """Load persisted invoice document cache once."""
        if self._cache_loaded:
            return
        stored = await self._store.async_load()
        if isinstance(stored, dict):
            self._doc_cache = stored
        self._cache_loaded = True

    async def _async_save_cache(self) -> None:
        """Persist bounded invoice document cache to Home Assistant storage."""
        if len(self._doc_cache) > _MAX_CACHED_INVOICES:
            keys_to_keep = list(self._doc_cache.keys())[-_MAX_CACHED_INVOICES:]
            self._doc_cache = {k: self._doc_cache[k] for k in keys_to_keep}
        await self._store.async_save(self._doc_cache)

    async def _async_ensure_invoice_docs_parsed(self, invoice: dict[str, Any]) -> bool:
        """Download and parse latest invoice XLSX & PDF if not already cached.

        Returns True if the cache was modified.
        """
        invoice_code = invoice.get("invoiceCode")
        if not invoice_code:
            return False
        cached = self._doc_cache.get(invoice_code)
        entry_cache: dict[str, Any] = dict(cached) if isinstance(cached, dict) else {}
        # Each document has its own parser version. One parsed by an older parser
        # is parsed again; its result stays, still marked as old, until the new
        # parse succeeds, so an error or a 404 never turns old data into current.
        entry_cache.pop("parser_version", None)
        need_xlsx = (
            not entry_cache.get("xlsx") or entry_cache.get("xlsx_version") != _PARSER_VERSION
        )
        need_pdf = not entry_cache.get("pdf") or entry_cache.get("pdf_version") != _PARSER_VERSION
        modified = False

        # 1. Detailed XLSX breakdown
        doc_number = invoice.get("documentNumber")
        doc_date = invoice.get("documentDate")
        if need_xlsx and doc_number and doc_date:
            try:
                _, raw_xlsx = await self.api.async_download_invoice_detail_xlsx(
                    self.customer_code, str(doc_number), str(doc_date)
                )
                entry_cache["xlsx"] = await self.hass.async_add_executor_job(
                    parse_invoice_detail_xlsx, raw_xlsx
                )
                entry_cache["xlsx_version"] = _PARSER_VERSION
                modified = True
            except AlperiaApiError as err:
                _LOGGER.debug("Invoice XLSX detail unavailable for %s: %s", invoice_code, err)
            except Exception as err:  # noqa: BLE001
                _LOGGER.warning("Failed to parse invoice XLSX for %s: %s", invoice_code, err)

        # 2. Invoice PDF (Scontrino dell'energia, F1/F2/F3, meter readings, monthly history)
        file_id = invoice.get("invoiceFileId")
        if need_pdf and file_id:
            try:
                _, raw_pdf = await self.api.async_download_file(str(file_id))
                entry_cache["pdf"] = await self.hass.async_add_executor_job(
                    parse_invoice_pdf, raw_pdf
                )
                entry_cache["pdf_version"] = _PARSER_VERSION
                modified = True
            except AlperiaApiError as err:
                _LOGGER.debug("Invoice PDF unavailable for %s: %s", invoice_code, err)
            except Exception as err:  # noqa: BLE001
                _LOGGER.warning("Failed to parse invoice PDF for %s: %s", invoice_code, err)

        if modified:
            self._doc_cache[invoice_code] = entry_cache
        return modified

    async def _async_update_data(self) -> AlperiaCoordinatorData:
        """Fetch latest data from Alperia Customer Portal API."""
        await self._async_load_cache()

        try:
            supplies_raw = await self.api.async_get_supplies(self.customer_code)
            invoices_raw = await self.api.async_get_all_invoices(
                self.customer_code,
                limit=self.invoice_limit,
            )
            notifications_raw = await self.api.async_get_notifications(page=1, page_size=20)
            open_requests = await self.api.async_get_service_requests(self.customer_code)
        except AlperiaAuthError as err:
            raise ConfigEntryAuthFailed(f"Alperia authentication failed: {err}") from err
        except (AlperiaConnectionError, AlperiaApiError) as err:
            raise UpdateFailed(f"Error communicating with Alperia API: {err}") from err

        # Count supplies per type for invoice fallback matching
        type_counts: dict[str, int] = {}
        for sup in supplies_raw:
            st = str(sup.get("supplyType") or SUPPLY_TYPE_POWER).lower()
            type_counts[st] = type_counts.get(st, 0) + 1
        known_codes = frozenset(
            str(sup.get("supplyCode")) for sup in supplies_raw if sup.get("supplyCode")
        )
        pod_owners = _build_pod_fallback_owners(supplies_raw)

        # Parse latest invoice PDF + XLSX per supply (only when not already cached!)
        cache_dirty = False
        if self.parse_documents and invoices_raw:
            for sup in supplies_raw:
                sup_code = str(sup.get("supplyCode") or "")
                sup_type = str(sup.get("supplyType") or SUPPLY_TYPE_POWER)
                if sup_type.lower() != SUPPLY_TYPE_POWER.lower():
                    continue
                sup_pod = _supply_pod(sup)
                allow_pod = not sup_pod or pod_owners.get(sup_pod.upper()) == sup_code
                matching = [
                    inv
                    for inv in invoices_raw
                    if _invoice_matches_supply(
                        inv,
                        sup_code,
                        sup_type,
                        type_counts.get(sup_type.lower(), 0),
                        sup_pod,
                        known_codes,
                        allow_pod_fallback=allow_pod,
                    )
                ]
                matching.sort(
                    key=lambda inv: (
                        (inv.get("endDate") or "")[:10],
                        (inv.get("documentDate") or "")[:10],
                    ),
                    reverse=True,
                )
                if matching and await self._async_ensure_invoice_docs_parsed(matching[0]):
                    cache_dirty = True

        if cache_dirty:
            await self._async_save_cache()

        supplies_map: dict[str, AlperiaSupplyData] = {}
        customer_segment: str | None = None
        for sup in supplies_raw:
            sup_code = str(sup.get("supplyCode") or "")
            if not sup_code:
                continue
            sup_type = str(sup.get("supplyType") or SUPPLY_TYPE_POWER)
            sup_pod = _supply_pod(sup)
            allow_pod = not sup_pod or pod_owners.get(sup_pod.upper()) == sup_code
            if not customer_segment:
                cust = (sup.get("contract") or {}).get("customer") or {}
                customer_segment = cust.get("segment")
            supplies_map[sup_code] = build_supply_data(
                sup,
                invoices_raw,
                self._doc_cache,
                type_counts.get(sup_type.lower(), 0),
                known_codes=known_codes,
                allow_pod_fallback=allow_pod,
            )

        notif_list = []
        for n in notifications_raw.get("notifications") or []:
            if isinstance(n, dict):
                notif_list.append(
                    {
                        "id": n.get("id"),
                        "type": n.get("type"),
                        "related_entity_code": n.get("related_entity_code"),
                        "is_read": bool(n.get("is_read")),
                        "created_at": n.get("created_at"),
                    }
                )

        return AlperiaCoordinatorData(
            customer_code=self.customer_code,
            customer_segment=customer_segment,
            supplies=supplies_map,
            unread_notifications=int(notifications_raw.get("unread_count") or 0),
            total_notifications=int(notifications_raw.get("total_count") or len(notif_list)),
            notifications=notif_list,
            open_requests=open_requests,
            last_sync_utc=datetime.now(UTC).isoformat(),
        )
