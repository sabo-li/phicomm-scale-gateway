"""Sensor entities for Phicomm Scale Gateway."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Callable

from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorEntityDescription,
    SensorStateClass,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import EntityCategory, PERCENTAGE, UnitOfMass
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN
from .coordinator import PhicommScaleCoordinator, compute_ideal_weight_kg


@dataclass(frozen=True, kw_only=True)
class PhicommSensorDescription(SensorEntityDescription):
    """Describes a Phicomm Scale Gateway sensor."""

    value_fn: Callable[[dict[str, Any]], Any]
    attrs_fn: Callable[[dict[str, Any]], dict[str, Any]] | None = None


def _latest(data: dict[str, Any]) -> dict[str, Any]:
    return data.get("latest") or {}


def _metrics(data: dict[str, Any]) -> dict[str, Any]:
    return _latest(data).get("metrics") or {}


def _ideal_kg(data: dict[str, Any]) -> float | None:
    val = _metrics(data).get("ideal_weight_kg")
    if isinstance(val, (int, float)):
        return round(float(val), 1)
    return compute_ideal_weight_kg(data.get("profile"))


def _weight_attrs(data: dict[str, Any]) -> dict[str, Any]:
    latest = _latest(data)
    previous = data.get("previous") or {}
    metrics = _metrics(data)
    profile = data.get("profile") or {}
    device = data.get("device") or {}
    weight = latest.get("weight_kg")
    prev_weight = previous.get("weight_kg")
    ideal = _ideal_kg(data)
    delta = (
        round(float(weight) - float(prev_weight), 2)
        if isinstance(weight, (int, float)) and isinstance(prev_weight, (int, float))
        else None
    )
    gap_ideal = (
        round(float(weight) - ideal, 2)
        if isinstance(weight, (int, float)) and ideal is not None
        else None
    )
    return {
        "weight_jin": round(float(weight) * 2, 1) if isinstance(weight, (int, float)) else None,
        "delta_kg": delta,
        "measured_at": latest.get("measured_at"),
        "ideal_weight_kg": ideal,
        "gap_to_ideal_kg": gap_ideal,
        "obesity_degree": metrics.get("obesity_degree"),
        "bmi": metrics.get("bmi"),
        "body_fat_percent": metrics.get("body_fat_percent"),
        "fat_mass_kg": metrics.get("fat_mass_kg"),
        "muscle_kg": metrics.get("muscle_kg"),
        "muscle_percent": metrics.get("muscle_percent"),
        "visceral_level": metrics.get("visceral_level"),
        "water_percent": metrics.get("water_percent"),
        "bmr_kcal": metrics.get("bmr_kcal"),
        "bone_kg": metrics.get("bone_kg"),
        "protein_percent": metrics.get("protein_percent"),
        "metabolic_age": metrics.get("metabolic_age"),
        "body_score": metrics.get("body_score"),
        "body_type": metrics.get("body_type"),
        "fat_grade": metrics.get("fat_grade"),
        "has_body_fat": metrics.get("has_body_fat"),
        "impedance_ohm": latest.get("impedance_ohm"),
        "contact": metrics.get("contact"),
        "scale_online": bool(device.get("online")),
        "profile_name": profile.get("name"),
        "profile_sex": profile.get("sex"),
        "profile_height_cm": profile.get("height_cm"),
        "recent_points": data.get("recent_points") or [],
    }


def _ideal_attrs(data: dict[str, Any]) -> dict[str, Any]:
    weight = _latest(data).get("weight_kg")
    ideal = _ideal_kg(data)
    return {
        "ideal_weight_jin": round(ideal * 2, 1) if ideal is not None else None,
        "gap_to_ideal_kg": (
            round(float(weight) - ideal, 2)
            if isinstance(weight, (int, float)) and ideal is not None
            else None
        ),
    }


SENSORS: tuple[PhicommSensorDescription, ...] = (
    PhicommSensorDescription(
        key="weight",
        translation_key="weight",
        icon="mdi:scale-bathroom",
        device_class=SensorDeviceClass.WEIGHT,
        native_unit_of_measurement=UnitOfMass.KILOGRAMS,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=2,
        value_fn=lambda d: _latest(d).get("weight_kg"),
        attrs_fn=_weight_attrs,
    ),
    PhicommSensorDescription(
        key="ideal_weight",
        translation_key="ideal_weight",
        icon="mdi:scale-balance",
        device_class=SensorDeviceClass.WEIGHT,
        native_unit_of_measurement=UnitOfMass.KILOGRAMS,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=1,
        value_fn=_ideal_kg,
        attrs_fn=_ideal_attrs,
    ),
    PhicommSensorDescription(
        key="bmi",
        translation_key="bmi",
        icon="mdi:human-male-height",
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=1,
        value_fn=lambda d: _metrics(d).get("bmi"),
    ),
    PhicommSensorDescription(
        key="body_fat_percent",
        translation_key="body_fat_percent",
        icon="mdi:water-percent",
        native_unit_of_measurement=PERCENTAGE,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=1,
        value_fn=lambda d: _metrics(d).get("body_fat_percent"),
    ),
    PhicommSensorDescription(
        key="fat_mass",
        translation_key="fat_mass",
        icon="mdi:weight-kilogram",
        device_class=SensorDeviceClass.WEIGHT,
        native_unit_of_measurement=UnitOfMass.KILOGRAMS,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=2,
        value_fn=lambda d: _metrics(d).get("fat_mass_kg"),
    ),
    PhicommSensorDescription(
        key="muscle_mass",
        translation_key="muscle_mass",
        icon="mdi:arm-flex",
        device_class=SensorDeviceClass.WEIGHT,
        native_unit_of_measurement=UnitOfMass.KILOGRAMS,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=2,
        value_fn=lambda d: _metrics(d).get("muscle_kg"),
    ),
    PhicommSensorDescription(
        key="muscle_percent",
        translation_key="muscle_percent",
        icon="mdi:arm-flex-outline",
        native_unit_of_measurement=PERCENTAGE,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=1,
        value_fn=lambda d: _metrics(d).get("muscle_percent"),
    ),
    PhicommSensorDescription(
        key="skeletal_muscle",
        translation_key="skeletal_muscle",
        icon="mdi:dumbbell",
        device_class=SensorDeviceClass.WEIGHT,
        native_unit_of_measurement=UnitOfMass.KILOGRAMS,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=2,
        value_fn=lambda d: _metrics(d).get("skeletal_muscle_kg"),
    ),
    PhicommSensorDescription(
        key="water_percent",
        translation_key="water_percent",
        icon="mdi:water",
        native_unit_of_measurement=PERCENTAGE,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=1,
        value_fn=lambda d: _metrics(d).get("water_percent"),
    ),
    PhicommSensorDescription(
        key="water_mass",
        translation_key="water_mass",
        icon="mdi:cup-water",
        device_class=SensorDeviceClass.WEIGHT,
        native_unit_of_measurement=UnitOfMass.KILOGRAMS,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=2,
        value_fn=lambda d: _metrics(d).get("water_kg"),
    ),
    PhicommSensorDescription(
        key="protein_percent",
        translation_key="protein_percent",
        icon="mdi:food-steak",
        native_unit_of_measurement=PERCENTAGE,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=1,
        value_fn=lambda d: _metrics(d).get("protein_percent"),
    ),
    PhicommSensorDescription(
        key="protein_mass",
        translation_key="protein_mass",
        icon="mdi:food-drumstick",
        device_class=SensorDeviceClass.WEIGHT,
        native_unit_of_measurement=UnitOfMass.KILOGRAMS,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=2,
        value_fn=lambda d: _metrics(d).get("protein_kg"),
    ),
    PhicommSensorDescription(
        key="bone_mass",
        translation_key="bone_mass",
        icon="mdi:bone",
        device_class=SensorDeviceClass.WEIGHT,
        native_unit_of_measurement=UnitOfMass.KILOGRAMS,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=2,
        value_fn=lambda d: _metrics(d).get("bone_kg"),
    ),
    PhicommSensorDescription(
        key="lbm",
        translation_key="lbm",
        icon="mdi:human",
        device_class=SensorDeviceClass.WEIGHT,
        native_unit_of_measurement=UnitOfMass.KILOGRAMS,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=2,
        value_fn=lambda d: _metrics(d).get("lbm_kg"),
    ),
    PhicommSensorDescription(
        key="visceral_fat_level",
        translation_key="visceral_fat_level",
        icon="mdi:stomach",
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=1,
        value_fn=lambda d: _metrics(d).get("visceral_level"),
    ),
    PhicommSensorDescription(
        key="bmr",
        translation_key="bmr",
        icon="mdi:fire",
        native_unit_of_measurement="kcal/d",
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=0,
        value_fn=lambda d: _metrics(d).get("bmr_kcal"),
    ),
    PhicommSensorDescription(
        key="metabolic_age",
        translation_key="metabolic_age",
        icon="mdi:calendar-heart",
        native_unit_of_measurement="yr",
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=0,
        value_fn=lambda d: _metrics(d).get("metabolic_age"),
    ),
    PhicommSensorDescription(
        key="body_score",
        translation_key="body_score",
        icon="mdi:heart-pulse",
        native_unit_of_measurement="pts",
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=0,
        value_fn=lambda d: _metrics(d).get("body_score"),
    ),
    PhicommSensorDescription(
        key="obesity_degree",
        translation_key="obesity_degree",
        icon="mdi:percent",
        native_unit_of_measurement=PERCENTAGE,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=1,
        value_fn=lambda d: _metrics(d).get("obesity_degree"),
    ),
    PhicommSensorDescription(
        key="body_type",
        translation_key="body_type",
        icon="mdi:human-handsup",
        value_fn=lambda d: _metrics(d).get("body_type"),
    ),
    PhicommSensorDescription(
        key="fat_grade",
        translation_key="fat_grade",
        icon="mdi:gauge",
        value_fn=lambda d: _metrics(d).get("fat_grade"),
    ),
    PhicommSensorDescription(
        key="impedance",
        translation_key="impedance",
        icon="mdi:omega",
        native_unit_of_measurement="Ω",
        state_class=SensorStateClass.MEASUREMENT,
        entity_category=EntityCategory.DIAGNOSTIC,
        suggested_display_precision=0,
        value_fn=lambda d: _latest(d).get("impedance_ohm"),
    ),
    PhicommSensorDescription(
        key="record_count",
        translation_key="record_count",
        icon="mdi:counter",
        state_class=SensorStateClass.TOTAL,
        entity_category=EntityCategory.DIAGNOSTIC,
        value_fn=lambda d: (d.get("device") or {}).get("count"),
    ),
)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up Phicomm Scale Gateway sensors."""
    coordinator: PhicommScaleCoordinator = hass.data[DOMAIN][entry.entry_id]
    async_add_entities(
        PhicommScaleSensor(coordinator, entry, desc) for desc in SENSORS
    )


class PhicommScaleSensor(CoordinatorEntity[PhicommScaleCoordinator], SensorEntity):
    """Representation of a Phicomm Scale Gateway biometric sensor."""

    entity_description: PhicommSensorDescription
    _attr_has_entity_name = True

    def __init__(
        self,
        coordinator: PhicommScaleCoordinator,
        entry: ConfigEntry,
        description: PhicommSensorDescription,
    ) -> None:
        super().__init__(coordinator)
        self.entity_description = description
        self._attr_unique_id = f"{entry.entry_id}_{description.key}"

    @property
    def device_info(self):
        return self.coordinator.device_info

    @property
    def native_value(self) -> Any:
        if not self.coordinator.data:
            return None
        return self.entity_description.value_fn(self.coordinator.data)

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        if not self.coordinator.data or not self.entity_description.attrs_fn:
            return None
        return self.entity_description.attrs_fn(self.coordinator.data)
