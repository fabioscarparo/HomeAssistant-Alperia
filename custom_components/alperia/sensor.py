"""Sensor platform for the Alperia integration."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import date
from typing import Any

from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorEntityDescription,
    SensorStateClass,
)
from homeassistant.const import (
    PERCENTAGE,
    EntityCategory,
    UnitOfEnergy,
    UnitOfPower,
)
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import AlperiaConfigEntry
from .const import INVOICE_STATUSES, SUPPLY_STATES, SUPPLY_TYPE_POWER
from .coordinator import (
    AlperiaCoordinatorData,
    AlperiaDataUpdateCoordinator,
    AlperiaSupplyData,
)
from .entity import AlperiaSupplyEntity, async_setup_supply_entities


@dataclass(frozen=True, kw_only=True)
class AlperiaSensorDescription(SensorEntityDescription):
    """Describe an Alperia sensor entity."""

    value_fn: Callable[[AlperiaSupplyData, AlperiaCoordinatorData], Any]
    attrs_fn: Callable[[AlperiaSupplyData, AlperiaCoordinatorData], dict[str, Any]] | None = None
    power_only: bool = False


def _invoice_attrs(sup: AlperiaSupplyData, _data: AlperiaCoordinatorData) -> dict[str, Any]:
    inv = sup.latest_invoice or {}
    doc = sup.latest_doc or {}
    return {
        "document_number": inv.get("document_number"),
        "invoice_code": inv.get("invoice_code"),
        "document_date": inv.get("document_date"),
        "period_start": inv.get("period_start"),
        "period_end": inv.get("period_end"),
        "due_date": inv.get("due_date"),
        "payment_date": inv.get("payment_date"),
        "is_paid": inv.get("is_paid"),
        "is_expired": inv.get("is_expired"),
        "sdd": inv.get("sdd"),
        "status": inv.get("status"),
        "payment_situation": doc.get("payment_situation"),
        "totale_bolletta": doc.get("totale_bolletta"),
        "canone_tv": doc.get("canone_tv"),
        "taxable_amount": doc.get("taxable_amount"),
        "vat_amount": doc.get("vat_amount"),
        "invoices_history": sup.invoices[:36],
    }


def _unpaid_attrs(sup: AlperiaSupplyData, _data: AlperiaCoordinatorData) -> dict[str, Any]:
    return {
        "unpaid_count": len(sup.unpaid_invoices),
        "overdue_count": len(sup.overdue_invoices),
        "next_due_date": sup.next_due_date.isoformat() if sup.next_due_date else None,
        "unpaid_invoices": sup.unpaid_invoices,
    }


def _yearly_spend_attrs(sup: AlperiaSupplyData, _data: AlperiaCoordinatorData) -> dict[str, Any]:
    return {
        "average_monthly_bill": sup.average_monthly_bill,
        "invoice_count_total": sup.invoice_count,
        "invoices_in_window": len(sup.invoices[:12]),
    }


def _energy_price_attrs(sup: AlperiaSupplyData, _data: AlperiaCoordinatorData) -> dict[str, Any]:
    doc = sup.latest_doc or {}
    # The price comes from the latest bill: describe the offer that bill was under.
    offer_box = doc.get("offer_box") or doc.get("previous_offer_box") or {}
    return {
        "unit_prices_by_band": doc.get("energy_unit_prices_by_band") or {},
        "quota_consumi_unit_price": doc.get("quota_consumi_unit_price"),
        "effective_kwh_cost": doc.get("effective_kwh_cost"),
        "offer_type": offer_box.get("offer_type"),
        "price_type": offer_box.get("price_type"),
        "from_previous_contract": bool(doc.get("from_previous_contract")),
    }


def _effective_cost_attrs(sup: AlperiaSupplyData, _data: AlperiaCoordinatorData) -> dict[str, Any]:
    doc = sup.latest_doc or {}
    return {
        "energy_unit_price": doc.get("energy_unit_price"),
        "quota_consumi_unit_price": doc.get("quota_consumi_unit_price"),
        "quota_consumi_amount": doc.get("quota_consumi_amount"),
        "quota_fissa": doc.get("quota_fissa"),
        "quota_potenza": doc.get("quota_potenza"),
        "fixed_monthly_cost": doc.get("fixed_monthly_cost"),
        "months_billed": doc.get("months_billed"),
        "from_previous_contract": bool(doc.get("from_previous_contract")),
        "accise_iva_amount": doc.get("accise_iva_amount"),
        "taxable_amount": doc.get("taxable_amount"),
        "vat_amount": doc.get("vat_amount"),
        "totale_bolletta": doc.get("totale_bolletta"),
        "canone_tv": doc.get("canone_tv"),
        "percentages": doc.get("percentages") or {},
        "breakdown": doc.get("breakdown") or {},
        "scontrino": doc.get("scontrino") or {},
        "line_items": doc.get("line_items") or [],
    }


def _consumption_attrs(sup: AlperiaSupplyData, _data: AlperiaCoordinatorData) -> dict[str, Any]:
    inv = sup.latest_invoice or {}
    doc = sup.latest_doc or {}
    return {
        "period_start": inv.get("period_start"),
        "period_end": inv.get("period_end"),
        "reading_type": doc.get("reading_type"),
        "estimated_kwh": doc.get("estimated_kwh"),
        "network_losses_kwh": doc.get("network_losses_kwh"),
        "f1_kwh": doc.get("consumption_f1_kwh"),
        "f2_kwh": doc.get("consumption_f2_kwh"),
        "f3_kwh": doc.get("consumption_f3_kwh"),
        "peak_kwh": doc.get("consumption_peak_kwh"),
        "offpeak_kwh": doc.get("consumption_offpeak_kwh"),
        "months_billed": doc.get("months_billed"),
        "periods": doc.get("consumption_periods") or [],
        "monthly_history": doc.get("monthly_history") or [],
    }


def _annual_consumption_attrs(sup: AlperiaSupplyData, _data: AlperiaCoordinatorData) -> dict[str, Any]:
    doc = sup.latest_doc or {}
    return {
        "period": doc.get("annual_consumption_period"),
        "contract_estimated_yearly_kwh": sup.contract_yearly_consumption_kwh,
        "source": "bill_pdf" if doc.get("annual_consumption_updated_kwh") is not None else "contract",
    }


def _max_power_attrs(sup: AlperiaSupplyData, _data: AlperiaCoordinatorData) -> dict[str, Any]:
    doc = sup.latest_doc or {}
    pmax_history = [
        {"month": m.get("month"), "pmax_kw": m.get("pmax_kw")}
        for m in (doc.get("monthly_history") or [])
        if m.get("pmax_kw") is not None
    ]
    return {
        "committed_power_kw": sup.committed_power_kw,
        "available_power_kw": sup.available_power_kw,
        "utilization_pct": sup.power_utilization_pct,
        "pmax_history": pmax_history,
    }


def _meter_total_attrs(sup: AlperiaSupplyData, _data: AlperiaCoordinatorData) -> dict[str, Any]:
    doc = sup.latest_doc or {}
    return {
        "meter_serial": doc.get("meter_serial"),
        "reading_date": doc.get("last_reading_date"),
        "reading_type": doc.get("last_reading_type"),
        "f1_kwh": doc.get("meter_reading_f1_kwh"),
        "f2_kwh": doc.get("meter_reading_f2_kwh"),
        "f3_kwh": doc.get("meter_reading_f3_kwh"),
    }


def _offer_attrs(sup: AlperiaSupplyData, data: AlperiaCoordinatorData) -> dict[str, Any]:
    doc = sup.latest_doc or {}
    offer_box = doc.get("offer_box") or {}
    return {
        "supply_code": sup.supply_code,
        "contract_code": sup.contract_code,
        "pod": sup.pod,
        "customer_code": data.customer_code,
        "customer_segment": data.customer_segment,
        "supply_type": sup.supply_type,
        "supply_state": sup.supply_state,
        "offer_code": sup.offer_code,
        "external_offer_code": sup.external_offer_code,
        "arera_offer_code": offer_box.get("arera_offer_code"),
        "offer_type": offer_box.get("offer_type"),
        "price_type": offer_box.get("price_type"),
        "conditions_start_date": offer_box.get("conditions_start_date"),
        "conditions_expiry_date": offer_box.get("conditions_expiry_date"),
        "days_to_offer_expiry": doc.get("days_to_offer_expiry"),
        "contract_expiry": offer_box.get("contract_expiry"),
        "early_termination_fee": offer_box.get("early_termination_fee"),
        "committed_power_kw": sup.committed_power_kw,
        "available_power_kw": sup.available_power_kw,
        "voltage": sup.voltage,
        "meter_type": sup.meter_type,
        "meter_serial": doc.get("meter_serial"),
        "three_phase": sup.three_phase,
        "billing_frequency": sup.billing_frequency,
        "payment_types": sup.payment_types,
        "sdd_active": sup.sdd_active,
        "mailing_type": sup.mailing_type,
        "activation_date": sup.activation_date,
        "stipulated_at": sup.stipulated_at,
        "distributor": sup.distributor,
        "emergency_phone": doc.get("emergency_phone"),
        "payment_situation": doc.get("payment_situation"),
    }


def _notifications_attrs(_sup: AlperiaSupplyData, data: AlperiaCoordinatorData) -> dict[str, Any]:
    return {
        "total_count": data.total_notifications,
        "notifications": data.notifications[:10],
        "open_requests_count": len(data.open_requests),
        "last_sync_utc": data.last_sync_utc,
    }


SENSOR_DESCRIPTIONS: tuple[AlperiaSensorDescription, ...] = (
    # --- Billing & Costs ---
    AlperiaSensorDescription(
        key="last_invoice_amount",
        translation_key="last_invoice_amount",
        device_class=SensorDeviceClass.MONETARY,
        native_unit_of_measurement="€",
        suggested_display_precision=2,
        icon="mdi:receipt-text-outline",
        value_fn=lambda sup, _: sup.latest_invoice.get("amount") if sup.latest_invoice else None,
        attrs_fn=_invoice_attrs,
    ),
    AlperiaSensorDescription(
        key="last_invoice_status",
        translation_key="last_invoice_status",
        device_class=SensorDeviceClass.ENUM,
        options=INVOICE_STATUSES,
        icon="mdi:file-check-outline",
        value_fn=lambda sup, _: sup.latest_invoice.get("status") if sup.latest_invoice else None,
    ),
    AlperiaSensorDescription(
        key="last_invoice_due_date",
        translation_key="last_invoice_due_date",
        device_class=SensorDeviceClass.DATE,
        icon="mdi:calendar-clock",
        value_fn=lambda sup, _: sup.next_due_date,
    ),
    AlperiaSensorDescription(
        key="unpaid_balance",
        translation_key="unpaid_balance",
        device_class=SensorDeviceClass.MONETARY,
        native_unit_of_measurement="€",
        suggested_display_precision=2,
        icon="mdi:cash-clock",
        value_fn=lambda sup, _: sup.unpaid_balance,
        attrs_fn=_unpaid_attrs,
    ),
    AlperiaSensorDescription(
        key="yearly_spend",
        translation_key="yearly_spend",
        device_class=SensorDeviceClass.MONETARY,
        state_class=SensorStateClass.TOTAL,
        native_unit_of_measurement="€",
        suggested_display_precision=2,
        icon="mdi:currency-eur",
        value_fn=lambda sup, _: sup.yearly_spend,
        attrs_fn=_yearly_spend_attrs,
    ),
    AlperiaSensorDescription(
        key="average_monthly_bill",
        translation_key="average_monthly_bill",
        device_class=SensorDeviceClass.MONETARY,
        native_unit_of_measurement="€",
        suggested_display_precision=2,
        icon="mdi:chart-line",
        value_fn=lambda sup, _: sup.average_monthly_bill,
    ),
    AlperiaSensorDescription(
        key="energy_unit_price",
        translation_key="energy_unit_price",
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement="€/kWh",
        suggested_display_precision=4,
        icon="mdi:tag-outline",
        power_only=True,
        value_fn=lambda sup, _: sup.latest_doc.get("energy_unit_price"),
        attrs_fn=_energy_price_attrs,
    ),
    AlperiaSensorDescription(
        key="variable_kwh_cost",
        translation_key="variable_kwh_cost",
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement="€/kWh",
        suggested_display_precision=4,
        icon="mdi:lightning-bolt-circle",
        power_only=True,
        value_fn=lambda sup, _: sup.latest_doc.get("quota_consumi_unit_price"),
    ),
    AlperiaSensorDescription(
        key="effective_kwh_cost",
        translation_key="effective_kwh_cost",
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement="€/kWh",
        suggested_display_precision=4,
        icon="mdi:calculator-variant-outline",
        power_only=True,
        value_fn=lambda sup, _: sup.latest_doc.get("effective_kwh_cost"),
        attrs_fn=_effective_cost_attrs,
    ),
    AlperiaSensorDescription(
        key="fixed_monthly_cost",
        translation_key="fixed_monthly_cost",
        device_class=SensorDeviceClass.MONETARY,
        native_unit_of_measurement="€",
        suggested_display_precision=2,
        icon="mdi:calendar-month-outline",
        power_only=True,
        value_fn=lambda sup, _: sup.latest_doc.get("fixed_monthly_cost"),
    ),
    AlperiaSensorDescription(
        key="canone_tv",
        translation_key="canone_tv",
        device_class=SensorDeviceClass.MONETARY,
        native_unit_of_measurement="€",
        suggested_display_precision=2,
        entity_category=EntityCategory.DIAGNOSTIC,
        icon="mdi:television-classic",
        power_only=True,
        value_fn=lambda sup, _: sup.latest_doc.get("canone_tv"),
    ),
    AlperiaSensorDescription(
        key="invoice_count",
        translation_key="invoice_count",
        state_class=SensorStateClass.TOTAL,
        entity_category=EntityCategory.DIAGNOSTIC,
        icon="mdi:file-document-multiple-outline",
        value_fn=lambda sup, _: sup.invoice_count,
    ),
    # --- Consumption & Bands ---
    AlperiaSensorDescription(
        key="last_billed_consumption",
        translation_key="last_billed_consumption",
        device_class=SensorDeviceClass.ENERGY,
        state_class=SensorStateClass.TOTAL,
        native_unit_of_measurement=UnitOfEnergy.KILO_WATT_HOUR,
        suggested_display_precision=2,
        icon="mdi:flash-outline",
        power_only=True,
        value_fn=lambda sup, _: sup.latest_doc.get("billed_kwh"),
        attrs_fn=_consumption_attrs,
    ),
    AlperiaSensorDescription(
        key="consumption_f1",
        translation_key="consumption_f1",
        device_class=SensorDeviceClass.ENERGY,
        state_class=SensorStateClass.TOTAL,
        native_unit_of_measurement=UnitOfEnergy.KILO_WATT_HOUR,
        suggested_display_precision=2,
        icon="mdi:weather-sunny",
        power_only=True,
        value_fn=lambda sup, _: sup.latest_doc.get("consumption_f1_kwh"),
    ),
    AlperiaSensorDescription(
        key="consumption_f2",
        translation_key="consumption_f2",
        device_class=SensorDeviceClass.ENERGY,
        state_class=SensorStateClass.TOTAL,
        native_unit_of_measurement=UnitOfEnergy.KILO_WATT_HOUR,
        suggested_display_precision=2,
        icon="mdi:weather-sunset",
        power_only=True,
        value_fn=lambda sup, _: sup.latest_doc.get("consumption_f2_kwh"),
    ),
    AlperiaSensorDescription(
        key="consumption_f3",
        translation_key="consumption_f3",
        device_class=SensorDeviceClass.ENERGY,
        state_class=SensorStateClass.TOTAL,
        native_unit_of_measurement=UnitOfEnergy.KILO_WATT_HOUR,
        suggested_display_precision=2,
        icon="mdi:weather-night",
        power_only=True,
        value_fn=lambda sup, _: sup.latest_doc.get("consumption_f3_kwh"),
    ),
    AlperiaSensorDescription(
        key="annual_consumption",
        translation_key="annual_consumption",
        device_class=SensorDeviceClass.ENERGY,
        state_class=SensorStateClass.TOTAL,
        native_unit_of_measurement=UnitOfEnergy.KILO_WATT_HOUR,
        suggested_display_precision=1,
        icon="mdi:counter",
        power_only=True,
        value_fn=lambda sup, _: (
            sup.latest_doc.get("annual_consumption_updated_kwh")
            if sup.latest_doc.get("annual_consumption_updated_kwh") is not None
            else sup.contract_yearly_consumption_kwh
        ),
        attrs_fn=_annual_consumption_attrs,
    ),
    # --- Power & Meter Readings ---
    AlperiaSensorDescription(
        key="max_power_drawn",
        translation_key="max_power_drawn",
        device_class=SensorDeviceClass.POWER,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=UnitOfPower.KILO_WATT,
        suggested_display_precision=2,
        icon="mdi:gauge",
        power_only=True,
        value_fn=lambda sup, _: sup.latest_doc.get("max_power_drawn_kw"),
        attrs_fn=_max_power_attrs,
    ),
    AlperiaSensorDescription(
        key="power_utilization",
        translation_key="power_utilization",
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=PERCENTAGE,
        suggested_display_precision=1,
        entity_category=EntityCategory.DIAGNOSTIC,
        icon="mdi:speedometer",
        power_only=True,
        value_fn=lambda sup, _: sup.power_utilization_pct,
    ),
    AlperiaSensorDescription(
        key="committed_power",
        translation_key="committed_power",
        device_class=SensorDeviceClass.POWER,
        native_unit_of_measurement=UnitOfPower.KILO_WATT,
        suggested_display_precision=1,
        entity_category=EntityCategory.DIAGNOSTIC,
        icon="mdi:transmission-tower",
        power_only=True,
        value_fn=lambda sup, _: sup.committed_power_kw,
    ),
    AlperiaSensorDescription(
        key="available_power",
        translation_key="available_power",
        device_class=SensorDeviceClass.POWER,
        native_unit_of_measurement=UnitOfPower.KILO_WATT,
        suggested_display_precision=1,
        entity_category=EntityCategory.DIAGNOSTIC,
        icon="mdi:transmission-tower-export",
        power_only=True,
        value_fn=lambda sup, _: sup.available_power_kw,
    ),
    AlperiaSensorDescription(
        key="meter_reading_total",
        translation_key="meter_reading_total",
        device_class=SensorDeviceClass.ENERGY,
        state_class=SensorStateClass.TOTAL_INCREASING,
        native_unit_of_measurement=UnitOfEnergy.KILO_WATT_HOUR,
        suggested_display_precision=2,
        icon="mdi:meter-electric-outline",
        power_only=True,
        value_fn=lambda sup, _: sup.latest_doc.get("meter_reading_total_kwh"),
        attrs_fn=_meter_total_attrs,
    ),
    AlperiaSensorDescription(
        key="meter_reading_f1",
        translation_key="meter_reading_f1",
        device_class=SensorDeviceClass.ENERGY,
        state_class=SensorStateClass.TOTAL_INCREASING,
        native_unit_of_measurement=UnitOfEnergy.KILO_WATT_HOUR,
        suggested_display_precision=2,
        entity_category=EntityCategory.DIAGNOSTIC,
        icon="mdi:meter-electric-outline",
        power_only=True,
        value_fn=lambda sup, _: sup.latest_doc.get("meter_reading_f1_kwh"),
    ),
    AlperiaSensorDescription(
        key="meter_reading_f2",
        translation_key="meter_reading_f2",
        device_class=SensorDeviceClass.ENERGY,
        state_class=SensorStateClass.TOTAL_INCREASING,
        native_unit_of_measurement=UnitOfEnergy.KILO_WATT_HOUR,
        suggested_display_precision=2,
        entity_category=EntityCategory.DIAGNOSTIC,
        icon="mdi:meter-electric-outline",
        power_only=True,
        value_fn=lambda sup, _: sup.latest_doc.get("meter_reading_f2_kwh"),
    ),
    AlperiaSensorDescription(
        key="meter_reading_f3",
        translation_key="meter_reading_f3",
        device_class=SensorDeviceClass.ENERGY,
        state_class=SensorStateClass.TOTAL_INCREASING,
        native_unit_of_measurement=UnitOfEnergy.KILO_WATT_HOUR,
        suggested_display_precision=2,
        entity_category=EntityCategory.DIAGNOSTIC,
        icon="mdi:meter-electric-outline",
        power_only=True,
        value_fn=lambda sup, _: sup.latest_doc.get("meter_reading_f3_kwh"),
    ),
    # --- Contract & Account ---
    AlperiaSensorDescription(
        key="supply_status",
        translation_key="supply_status",
        device_class=SensorDeviceClass.ENUM,
        options=SUPPLY_STATES,
        icon="mdi:lightning-bolt",
        value_fn=lambda sup, _: sup.supply_state,
    ),
    AlperiaSensorDescription(
        key="offer_name",
        translation_key="offer_name",
        icon="mdi:file-certificate-outline",
        value_fn=lambda sup, _: sup.offer_name,
        attrs_fn=_offer_attrs,
    ),
    AlperiaSensorDescription(
        key="offer_expiry_date",
        translation_key="offer_expiry_date",
        device_class=SensorDeviceClass.DATE,
        icon="mdi:calendar-alert",
        value_fn=lambda sup, _: sup.offer_expiry_date,
    ),
    AlperiaSensorDescription(
        key="unread_notifications",
        translation_key="unread_notifications",
        entity_category=EntityCategory.DIAGNOSTIC,
        icon="mdi:bell-badge-outline",
        value_fn=lambda _sup, data: data.unread_notifications,
        attrs_fn=_notifications_attrs,
    ),
)


class AlperiaSensorEntity(AlperiaSupplyEntity, SensorEntity):
    """Representation of an Alperia sensor."""

    entity_description: AlperiaSensorDescription

    # Long lists the cards read live. In the recorder they add up to more than
    # 16 KB per state, over which Home Assistant drops all the attributes.
    _unrecorded_attributes = frozenset(
        {
            "invoices_history",
            "line_items",
            "monthly_history",
            "notifications",
            "periods",
            "pmax_history",
            "unpaid_invoices",
        }
    )

    def __init__(
        self,
        coordinator: AlperiaDataUpdateCoordinator,
        supply_code: str,
        description: AlperiaSensorDescription,
    ) -> None:
        """Initialize the sensor."""
        super().__init__(coordinator, supply_code, description.translation_key or description.key)
        self.entity_description = description

    @property
    def native_value(self) -> Any:
        """Return the current sensor state."""
        sup = self.supply
        if sup is None or self.coordinator.data is None:
            return None
        val = self.entity_description.value_fn(sup, self.coordinator.data)
        if self.entity_description.device_class == SensorDeviceClass.DATE and isinstance(val, str):
            try:
                return date.fromisoformat(val[:10])
            except ValueError:
                return None
        return val

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        """Return optional rich attributes for automations and the custom card."""
        if not self.entity_description.attrs_fn:
            return None
        sup = self.supply
        if sup is None or self.coordinator.data is None:
            return None
        return self.entity_description.attrs_fn(sup, self.coordinator.data)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: AlperiaConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up Alperia sensor entities from a config entry."""
    coordinator = entry.runtime_data

    def _create(supply: AlperiaSupplyData) -> list[AlperiaSensorEntity]:
        is_power = supply.supply_type.lower() == SUPPLY_TYPE_POWER.lower()
        return [
            AlperiaSensorEntity(coordinator, supply.supply_code, desc)
            for desc in SENSOR_DESCRIPTIONS
            if is_power or not desc.power_only
        ]

    async_setup_supply_entities(entry, async_add_entities, _create)
