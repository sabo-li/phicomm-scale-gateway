"""Button entities for Phicomm Scale Gateway."""

from __future__ import annotations

from homeassistant.components.button import ButtonEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN
from .coordinator import PhicommScaleCoordinator


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up Phicomm Scale Gateway button entities."""
    coordinator: PhicommScaleCoordinator = hass.data[DOMAIN][entry.entry_id]
    async_add_entities(
        [
            PhicommRefreshButton(coordinator, entry),
            PhicommRecomputeButton(coordinator, entry),
        ]
    )


class PhicommRefreshButton(CoordinatorEntity[PhicommScaleCoordinator], ButtonEntity):
    """Button to force an immediate poll from the local gateway."""

    _attr_has_entity_name = True
    _attr_translation_key = "refresh_now"
    _attr_icon = "mdi:refresh"

    def __init__(self, coordinator: PhicommScaleCoordinator, entry: ConfigEntry) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{entry.entry_id}_refresh_now"

    @property
    def device_info(self):
        return self.coordinator.device_info

    async def async_press(self) -> None:
        await self.coordinator.async_request_refresh()


class PhicommRecomputeButton(CoordinatorEntity[PhicommScaleCoordinator], ButtonEntity):
    """Button to trigger POST /api/records/recompute on the gateway."""

    _attr_has_entity_name = True
    _attr_translation_key = "recompute_history"
    _attr_icon = "mdi:calculator-variant"
    _attr_entity_category = EntityCategory.CONFIG

    def __init__(self, coordinator: PhicommScaleCoordinator, entry: ConfigEntry) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{entry.entry_id}_recompute_history"

    @property
    def device_info(self):
        return self.coordinator.device_info

    async def async_press(self) -> None:
        await self.coordinator.async_recompute_history()
