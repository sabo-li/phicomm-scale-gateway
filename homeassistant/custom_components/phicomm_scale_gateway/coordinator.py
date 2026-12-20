"""DataUpdateCoordinator for Phicomm Scale Gateway."""

from __future__ import annotations

import asyncio
from datetime import timedelta
import logging
from typing import Any

import aiohttp

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryAuthFailed
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.entity import DeviceInfo
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed

from .const import (
    CONF_API_TOKEN,
    CONF_BASE_URL,
    CONF_SCAN_INTERVAL,
    DEFAULT_SCAN_INTERVAL,
    DOMAIN,
)

_LOGGER = logging.getLogger(__name__)


def compute_ideal_weight_kg(profile: dict[str, Any] | None) -> float | None:
    """Compute clinical ideal weight (kg) from height_cm and sex."""
    if not profile:
        return None
    height = profile.get("height_cm")
    if not isinstance(height, (int, float)) or height < 50 or height > 250:
        return None
    sex = str(profile.get("sex") or "male").lower()
    ideal = 0.6 * (height - 70.0) if sex == "female" else 0.7 * (height - 80.0)
    return round(max(1.0, ideal), 1)


class PhicommScaleCoordinator(DataUpdateCoordinator[dict[str, Any]]):
    """Coordinator polling the local Phicomm Scale Gateway HTTP API."""

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry) -> None:
        self.entry = entry
        self.base_url = str(entry.data[CONF_BASE_URL]).rstrip("/")
        self.api_token = str(
            entry.options.get(CONF_API_TOKEN, entry.data.get(CONF_API_TOKEN, ""))
        ).strip()
        interval = int(
            entry.options.get(
                CONF_SCAN_INTERVAL,
                entry.data.get(CONF_SCAN_INTERVAL, DEFAULT_SCAN_INTERVAL),
            )
        )
        super().__init__(
            hass,
            _LOGGER,
            name=f"{DOMAIN}_{entry.entry_id}",
            update_interval=timedelta(seconds=max(10, interval)),
        )

    def _headers(self) -> dict[str, str]:
        headers = {"Accept": "application/json"}
        if self.api_token:
            headers["Authorization"] = f"Bearer {self.api_token}"
        return headers

    async def _fetch_json(
        self, session: aiohttp.ClientSession, path: str, method: str = "GET", payload: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        url = f"{self.base_url}{path}"
        timeout = aiohttp.ClientTimeout(total=10)
        try:
            async with session.request(
                method, url, headers=self._headers(), json=payload, timeout=timeout
            ) as resp:
                if resp.status == 401:
                    raise ConfigEntryAuthFailed("Gateway API token is missing or invalid")
                if resp.status >= 400:
                    text = await resp.text()
                    raise UpdateFailed(f"HTTP {resp.status} from {path}: {text[:160]}")
                return await resp.json(content_type=None)
        except ConfigEntryAuthFailed:
            raise
        except (aiohttp.ClientError, asyncio.TimeoutError) as err:
            raise UpdateFailed(f"Error communicating with gateway {self.base_url}: {err}") from err

    async def _async_update_data(self) -> dict[str, Any]:
        session = async_get_clientsession(self.hass)
        status_res, latest_res, records_res = await asyncio.gather(
            self._fetch_json(session, "/api/status"),
            self._fetch_json(session, "/api/latest"),
            self._fetch_json(session, "/api/records?limit=14"),
        )

        items = records_res.get("items") or []
        # Sort ascending for sparkline rendering in Lovelace card
        sorted_items = sorted(
            items,
            key=lambda r: (str(r.get("measured_at", "")), int(r.get("id", 0))),
        )
        recent_points = [
            {
                "t": str(r.get("measured_at", "")),
                "w": r.get("weight_kg"),
                "bmi": (r.get("metrics") or {}).get("bmi"),
                "fat": (r.get("metrics") or {}).get("body_fat_percent"),
                "muscle": (r.get("metrics") or {}).get("muscle_kg"),
                "visceral": (r.get("metrics") or {}).get("visceral_level"),
                "water": (r.get("metrics") or {}).get("water_percent"),
                "bone": (r.get("metrics") or {}).get("bone_kg"),
                "score": (r.get("metrics") or {}).get("body_score"),
                "impedance": r.get("impedance_ohm"),
            }
            for r in sorted_items
            if isinstance(r.get("weight_kg"), (int, float))
        ]

        return {
            "version": status_res.get("version") or "1.2.0",
            "profile": latest_res.get("profile") or status_res.get("profile") or {},
            "device": latest_res.get("device") or status_res.get("device") or {},
            "devices": status_res.get("devices") or [],
            "latest": latest_res.get("latest"),
            "previous": latest_res.get("previous"),
            "recent_points": recent_points,
        }

    async def async_recompute_history(self) -> int:
        """Ask the gateway to recompute body composition for historical records."""
        session = async_get_clientsession(self.hass)
        res = await self._fetch_json(session, "/api/records/recompute", method="POST", payload={})
        await self.async_request_refresh()
        return int(res.get("updated") or 0)

    @property
    def device_info(self) -> DeviceInfo:
        """Return Home Assistant DeviceInfo representing the bound Phicomm scale."""
        data = self.data or {}
        device = data.get("device") or {}
        devices = data.get("devices") or []
        active = next((d for d in devices if d.get("active", True)), None)
        mac = (active or {}).get("mac") or device.get("mac")
        name = (active or {}).get("name") or "斐讯 S7 体脂秤"
        identifier = mac or self.entry.entry_id

        return DeviceInfo(
            identifiers={(DOMAIN, identifier)},
            manufacturer="Phicomm (Local Gateway)",
            model="S7 / S7P Smart Scale",
            name=name,
            sw_version=str(data.get("version") or "1.2.0"),
            configuration_url=f"{self.base_url}/app/",
        )
