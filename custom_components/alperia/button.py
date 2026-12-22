"""Button platform for the Alperia integration."""

from __future__ import annotations

from homeassistant.components.button import ButtonEntity, ButtonEntityDescription
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import AlperiaConfigEntry
from .coordinator import AlperiaDataUpdateCoordinator
from .entity import AlperiaSupplyEntity, async_setup_supply_entities

REFRESH_BUTTON_DESCRIPTION = ButtonEntityDescription(
    key="refresh_data",
    translation_key="refresh_data",
    icon="mdi:refresh",
)


class AlperiaRefreshButtonEntity(AlperiaSupplyEntity, ButtonEntity):
    """Button entity to manually refresh Alperia account data."""

    entity_description = REFRESH_BUTTON_DESCRIPTION

    def __init__(
        self,
        coordinator: AlperiaDataUpdateCoordinator,
        supply_code: str,
    ) -> None:
        """Initialize the refresh button."""
        super().__init__(coordinator, supply_code, REFRESH_BUTTON_DESCRIPTION.translation_key or "refresh_data")

    async def async_press(self) -> None:
        """Trigger an immediate coordinator data refresh."""
        await self.coordinator.async_request_refresh()


async def async_setup_entry(
    hass: HomeAssistant,
    entry: AlperiaConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up Alperia button entities from a config entry."""
    coordinator = entry.runtime_data
    async_setup_supply_entities(
        entry,
        async_add_entities,
        lambda supply: [AlperiaRefreshButtonEntity(coordinator, supply.supply_code)],
    )
