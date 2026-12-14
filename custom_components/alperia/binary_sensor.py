"""Binary sensor platform for the Alperia integration."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass

from homeassistant.components.binary_sensor import (
    BinarySensorDeviceClass,
    BinarySensorEntity,
    BinarySensorEntityDescription,
)
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import AlperiaConfigEntry
from .coordinator import AlperiaDataUpdateCoordinator, AlperiaSupplyData
from .entity import AlperiaSupplyEntity


@dataclass(frozen=True, kw_only=True)
class AlperiaBinarySensorDescription(BinarySensorEntityDescription):
    """Describe an Alperia binary sensor entity."""

    is_on_fn: Callable[[AlperiaSupplyData], bool | None]


BINARY_SENSOR_DESCRIPTIONS: tuple[AlperiaBinarySensorDescription, ...] = (
    AlperiaBinarySensorDescription(
        key="unpaid_invoices",
        translation_key="unpaid_invoices",
        device_class=BinarySensorDeviceClass.PROBLEM,
        icon="mdi:receipt-text-clock-outline",
        is_on_fn=lambda sup: len(sup.unpaid_invoices) > 0,
    ),
    AlperiaBinarySensorDescription(
        key="overdue_invoices",
        translation_key="overdue_invoices",
        device_class=BinarySensorDeviceClass.PROBLEM,
        icon="mdi:alert-circle-outline",
        is_on_fn=lambda sup: len(sup.overdue_invoices) > 0,
    ),
    AlperiaBinarySensorDescription(
        key="sdd_active",
        translation_key="sdd_active",
        entity_category=EntityCategory.DIAGNOSTIC,
        icon="mdi:bank-check",
        is_on_fn=lambda sup: sup.sdd_active,
    ),
    AlperiaBinarySensorDescription(
        key="offer_expiring_soon",
        translation_key="offer_expiring_soon",
        device_class=BinarySensorDeviceClass.PROBLEM,
        icon="mdi:calendar-alert",
        is_on_fn=lambda sup: sup.offer_expiring_soon,
    ),
)


class AlperiaBinarySensorEntity(AlperiaSupplyEntity, BinarySensorEntity):
    """Representation of an Alperia binary sensor."""

    entity_description: AlperiaBinarySensorDescription

    def __init__(
        self,
        coordinator: AlperiaDataUpdateCoordinator,
        supply_code: str,
        description: AlperiaBinarySensorDescription,
    ) -> None:
        """Initialize the binary sensor."""
        super().__init__(coordinator, supply_code, description.translation_key or description.key)
        self.entity_description = description

    @property
    def is_on(self) -> bool | None:
        """Return True when the binary sensor condition holds."""
        sup = self.supply
        if sup is None:
            return None
        return self.entity_description.is_on_fn(sup)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: AlperiaConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up Alperia binary sensors from a config entry."""
    coordinator = entry.runtime_data
    entities: list[AlperiaBinarySensorEntity] = []
    if coordinator.data:
        for supply_code in coordinator.data.supplies:
            for desc in BINARY_SENSOR_DESCRIPTIONS:
                entities.append(AlperiaBinarySensorEntity(coordinator, supply_code, desc))
    async_add_entities(entities)
