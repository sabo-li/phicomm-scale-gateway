"""Config flow for Phicomm Scale Gateway."""

from __future__ import annotations

import asyncio
from typing import Any
from urllib.parse import urlparse

import aiohttp
import voluptuous as vol

from homeassistant import config_entries
from homeassistant.core import callback
from homeassistant.data_entry_flow import FlowResult
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .const import (
    CONF_API_TOKEN,
    CONF_BASE_URL,
    CONF_SCAN_INTERVAL,
    DEFAULT_SCAN_INTERVAL,
    DOMAIN,
    MAX_SCAN_INTERVAL,
    MIN_SCAN_INTERVAL,
)


def _normalize_base_url(raw: str) -> str | None:
    text = (raw or "").strip().rstrip("/")
    if not text:
        return None
    if not text.startswith(("http://", "https://")):
        text = f"http://{text}"
    parsed = urlparse(text)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return None
    path = "" if parsed.path == "/" else parsed.path.rstrip("/")
    return f"{parsed.scheme}://{parsed.netloc}{path}"


async def _validate_gateway(
    hass, base_url: str, api_token: str
) -> dict[str, Any]:
    session = async_get_clientsession(hass)
    headers = {"Accept": "application/json"}
    if api_token:
        headers["Authorization"] = f"Bearer {api_token}"
    timeout = aiohttp.ClientTimeout(total=8)
    async with session.get(f"{base_url}/api/status", headers=headers, timeout=timeout) as resp:
        if resp.status == 401:
            raise PermissionError("invalid_auth")
        if resp.status >= 400:
            raise ConnectionError(f"http_{resp.status}")
        return await resp.json(content_type=None)


class PhicommScaleConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    """Handle a config flow for Phicomm Scale Gateway."""

    VERSION = 1

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        errors: dict[str, str] = {}

        if user_input is not None:
            base_url = _normalize_base_url(user_input.get(CONF_BASE_URL, ""))
            api_token = str(user_input.get(CONF_API_TOKEN, "") or "").strip()
            scan_interval = int(user_input.get(CONF_SCAN_INTERVAL, DEFAULT_SCAN_INTERVAL))

            if not base_url:
                errors["base"] = "invalid_url"
            else:
                try:
                    info = await _validate_gateway(self.hass, base_url, api_token)
                except PermissionError:
                    errors["base"] = "invalid_auth"
                except (aiohttp.ClientError, asyncio.TimeoutError, ConnectionError):
                    errors["base"] = "cannot_connect"
                except Exception:
                    errors["base"] = "unknown"
                else:
                    await self.async_set_unique_id(base_url)
                    self._abort_if_unique_id_configured()
                    profile = info.get("profile") or {}
                    title = f"斐讯体脂秤 ({profile.get('name') or urlparse(base_url).hostname})"
                    return self.async_create_entry(
                        title=title,
                        data={
                            CONF_BASE_URL: base_url,
                            CONF_API_TOKEN: api_token,
                            CONF_SCAN_INTERVAL: scan_interval,
                        },
                    )

        schema = vol.Schema(
            {
                vol.Required(
                    CONF_BASE_URL,
                    default=(user_input or {}).get(CONF_BASE_URL, "http://192.168.1.10:8088"),
                ): str,
                vol.Optional(
                    CONF_API_TOKEN,
                    default=(user_input or {}).get(CONF_API_TOKEN, ""),
                ): str,
                vol.Optional(
                    CONF_SCAN_INTERVAL,
                    default=(user_input or {}).get(CONF_SCAN_INTERVAL, DEFAULT_SCAN_INTERVAL),
                ): vol.All(vol.Coerce(int), vol.Range(min=MIN_SCAN_INTERVAL, max=MAX_SCAN_INTERVAL)),
            }
        )
        return self.async_show_form(step_id="user", data_schema=schema, errors=errors)

    @staticmethod
    @callback
    def async_get_options_flow(
        config_entry: config_entries.ConfigEntry,
    ) -> PhicommScaleOptionsFlow:
        return PhicommScaleOptionsFlow(config_entry)


class PhicommScaleOptionsFlow(config_entries.OptionsFlow):
    """Handle options flow for Phicomm Scale Gateway."""

    def __init__(self, config_entry: config_entries.ConfigEntry) -> None:
        self._entry = config_entry

    async def async_step_init(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        if user_input is not None:
            return self.async_create_entry(title="", data=user_input)

        current_token = self._entry.options.get(
            CONF_API_TOKEN, self._entry.data.get(CONF_API_TOKEN, "")
        )
        current_interval = self._entry.options.get(
            CONF_SCAN_INTERVAL,
            self._entry.data.get(CONF_SCAN_INTERVAL, DEFAULT_SCAN_INTERVAL),
        )
        schema = vol.Schema(
            {
                vol.Optional(CONF_API_TOKEN, default=current_token): str,
                vol.Optional(CONF_SCAN_INTERVAL, default=current_interval): vol.All(
                    vol.Coerce(int),
                    vol.Range(min=MIN_SCAN_INTERVAL, max=MAX_SCAN_INTERVAL),
                ),
            }
        )
        return self.async_show_form(step_id="init", data_schema=schema)
