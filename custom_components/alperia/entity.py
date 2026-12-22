"""Base entity for the Alperia integration."""

from __future__ import annotations

from collections.abc import Callable, Iterable

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import callback
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity import Entity
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN, PORTAL_URL, SUPPLY_TYPE_POWER
from .coordinator import AlperiaDataUpdateCoordinator, AlperiaSupplyData


@callback
def async_setup_supply_entities(
    entry: ConfigEntry[AlperiaDataUpdateCoordinator],
    async_add_entities: AddEntitiesCallback,
    create_entities: Callable[[AlperiaSupplyData], Iterable[Entity]],
) -> None:
    """Add the entities of every supply, now and when a new supply appears.

    Alperia gives a supply a new code when its contract moves to another system,
    so a supply can show up while Home Assistant is running.
    """
    coordinator = entry.runtime_data
    known: set[str] = set()

    @callback
    def _add_new_supplies() -> None:
        if not coordinator.data:
            return
        new_codes = [code for code in coordinator.data.supplies if code not in known]
        if not new_codes:
            return
        known.update(new_codes)
        async_add_entities(
            [
                entity
                for code in new_codes
                for entity in create_entities(coordinator.data.supplies[code])
            ]
        )

    _add_new_supplies()
    entry.async_on_unload(coordinator.async_add_listener(_add_new_supplies))


class AlperiaSupplyEntity(CoordinatorEntity[AlperiaDataUpdateCoordinator]):
    """Base entity linked to a single Alperia utility supply device."""

    _attr_has_entity_name = True

    def __init__(
        self,
        coordinator: AlperiaDataUpdateCoordinator,
        supply_code: str,
        translation_key: str,
    ) -> None:
        """Initialize the Alperia supply entity."""
        super().__init__(coordinator)
        self._supply_code = supply_code
        self._attr_translation_key = translation_key
        self._attr_unique_id = f"{coordinator.customer_code}_{supply_code}_{translation_key}"

    @property
    def supply(self) -> AlperiaSupplyData | None:
        """Return the latest supply snapshot from the coordinator."""
        if not self.coordinator.data:
            return None
        return self.coordinator.data.supplies.get(self._supply_code)

    @property
    def available(self) -> bool:
        """Return True if coordinator succeeded and this supply exists."""
        return super().available and self.supply is not None

    @property
    def device_info(self) -> DeviceInfo:
        """Return Home Assistant device metadata for this supply."""
        sup = self.supply
        is_power = not sup or sup.supply_type.lower() == SUPPLY_TYPE_POWER.lower()
        model = "Fornitura Luce" if is_power else f"Fornitura {sup.supply_type}"
        model_id = "power_supply" if is_power else "gas_supply"
        pod_label = sup.pod if sup and sup.pod else self._supply_code
        device_name = (
            f"Alperia Luce ({pod_label})"
            if is_power
            else f"Alperia {sup.supply_type} ({pod_label})"
        )
        return DeviceInfo(
            identifiers={(DOMAIN, f"{self.coordinator.customer_code}_{self._supply_code}")},
            manufacturer="Alperia",
            model=model,
            model_id=model_id,
            name=device_name,
            serial_number=sup.latest_doc.get("meter_serial") if sup else None,
            configuration_url=PORTAL_URL,
        )
