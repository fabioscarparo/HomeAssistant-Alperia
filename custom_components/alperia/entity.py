"""Base entity for the Alperia integration."""

from __future__ import annotations

from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN, PORTAL_URL, SUPPLY_TYPE_POWER
from .coordinator import AlperiaDataUpdateCoordinator, AlperiaSupplyData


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
