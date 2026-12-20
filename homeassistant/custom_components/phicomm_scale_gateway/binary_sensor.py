"""Binary sensor entities for Phicomm Scale Gateway."""

from __future__ import annotations

from homeassistant.components.binary_sensor import (
    BinarySensorDeviceClass,
    BinarySensorEntity,
)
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
    """Set up Phicomm Scale Gateway binary sensors."""
    coordinator: PhicommScaleCoordinator = hass.data[DOMAIN][entry.entry_id]
    async_add_entities(
        [
            PhicommScaleOnlineSensor(coordinator, entry),
            PhicommScaleContactProblemSensor(coordinator, entry),
        ]
    )


class PhicommScaleOnlineSensor(
    CoordinatorEntity[PhicommScaleCoordinator], BinarySensorEntity
):
    """Indicates whether the Phicomm S7 scale recently connected to the gateway."""

    _attr_has_entity_name = True
    _attr_translation_key = "scale_online"
    _attr_device_class = BinarySensorDeviceClass.CONNECTIVITY

    def __init__(self, coordinator: PhicommScaleCoordinator, entry: ConfigEntry) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{entry.entry_id}_scale_online"

    @property
    def device_info(self):
        return self.coordinator.device_info

    @property
    def is_on(self) -> bool:
        device = (self.coordinator.data or {}).get("device") or {}
        return bool(device.get("online"))

    @property
    def extra_state_attributes(self) -> dict[str, object]:
        device = (self.coordinator.data or {}).get("device") or {}
        return {
            "last_seen": device.get("last_seen"),
            "mac": device.get("mac"),
            "ip": device.get("ip"),
        }


class PhicommScaleContactProblemSensor(
    CoordinatorEntity[PhicommScaleCoordinator], BinarySensorEntity
):
    """Diagnostic sensor flagging missing impedance or handle contact issues."""

    _attr_has_entity_name = True
    _attr_translation_key = "handle_contact_issue"
    _attr_device_class = BinarySensorDeviceClass.PROBLEM
    _attr_entity_category = EntityCategory.DIAGNOSTIC

    def __init__(self, coordinator: PhicommScaleCoordinator, entry: ConfigEntry) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{entry.entry_id}_handle_contact_issue"

    @property
    def device_info(self):
        return self.coordinator.device_info

    @property
    def is_on(self) -> bool | None:
        latest = (self.coordinator.data or {}).get("latest")
        if not latest:
            return None
        metrics = latest.get("metrics") or {}
        return metrics.get("has_body_fat") is False or metrics.get("contact") == "feet_only"
