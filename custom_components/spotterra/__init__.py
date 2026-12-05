"""Spotterra pro Home Assistant.

Co je nad tebou, příští přelet, příští průlet ISS — a události
s hotovou větou pro reproduktor. Stav i události přichází jedním
dotazem co 30 s (`coordinator.py`); veškerá logika je v `api.py`,
aby šla testovat bez Home Assistantu.

Radar (5. 12. 2026): karta `custom:spotterra-radar` se integrace ptá
přes websocket `spotterra/radar` a integrace serveru přes `radar.py`
(cache 4 s). Kartu servíruje a do frontendu zaregistruje integrace
sama, uživatel nic nepřidává do zdrojů panelu. Letadla na mapě jsou
entity `geo_location` (`geo_location.py`). Všechno zdarma.

Panel „Radar“ v postranním menu (0.2.1): vlastník 5. 12. chtěl, aby si
uživatel radar nemusel přidávat ručně. Do cizích dashboardů integrace
nepíše (patří uživateli a úložiště panelů není veřejné API), ale vlastní
panel přes `panel_custom` je oficiální cesta: objeví se po nastavení
integrace a zmizí po jejím odebrání.
"""
from __future__ import annotations

import logging
import os

import voluptuous as vol

from homeassistant.components import frontend, panel_custom, websocket_api
from homeassistant.components.frontend import add_extra_js_url
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry, ConfigEntryState
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.typing import ConfigType

from . import api
from .const import DOMAIN, KARTA_URL, PANEL_IKONA, PANEL_NAZEV, PANEL_URL, WS_RADAR
from .coordinator import SpotterraCoordinator

_LOGGER = logging.getLogger(__name__)

PLATFORMS: list[Platform] = [Platform.SENSOR, Platform.BINARY_SENSOR, Platform.EVENT,
                             Platform.GEO_LOCATION]

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

type SpotterraConfigEntry = ConfigEntry[SpotterraCoordinator]


def _verze() -> str:
    import json
    try:
        with open(os.path.join(os.path.dirname(__file__), "manifest.json"), encoding="utf-8") as f:
            return str(json.load(f).get("version") or "0")
    except (OSError, ValueError):
        return "0"


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Karta a websocket jednou za běh HA, ne za každé nastavení."""
    cesta = os.path.join(os.path.dirname(__file__), "www", "spotterra-radar-card.js")
    await hass.http.async_register_static_paths([StaticPathConfig(KARTA_URL, cesta, True)])
    # ?v= podle verze integrace: po aktualizaci přes HACS prohlížeč
    # nedrží starou kartu z cache.
    url = f"{KARTA_URL}?v={await hass.async_add_executor_job(_verze)}"
    add_extra_js_url(hass, url)
    hass.data.setdefault(DOMAIN, {})["karta_url"] = url
    websocket_api.async_register_command(hass, ws_radar)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: SpotterraConfigEntry) -> bool:
    coordinator = SpotterraCoordinator(hass, entry)
    await coordinator.async_config_entry_first_refresh()
    entry.runtime_data = coordinator
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    await _panel_zapnout(hass)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: SpotterraConfigEntry) -> bool:
    ok = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if ok and not any(e.state is ConfigEntryState.LOADED and e.entry_id != entry.entry_id
                      for e in hass.config_entries.async_entries(DOMAIN)):
        _panel_vypnout(hass)
    return ok


async def _panel_zapnout(hass: HomeAssistant) -> None:
    """Panel „Radar“ jednou za běh, i při víc nastaveních (doma, chata)."""
    data = hass.data.setdefault(DOMAIN, {})
    if data.get("panel"):
        return
    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=PANEL_URL,
        webcomponent_name="spotterra-radar-panel",
        sidebar_title=PANEL_NAZEV,
        sidebar_icon=PANEL_IKONA,
        module_url=data.get("karta_url") or KARTA_URL,
        require_admin=False,
    )
    data["panel"] = True


@callback
def _panel_vypnout(hass: HomeAssistant) -> None:
    data = hass.data.setdefault(DOMAIN, {})
    if data.pop("panel", False):
        frontend.async_remove_panel(hass, PANEL_URL)


@callback
def _nastaveni(hass: HomeAssistant, entry_id: str | None):
    for e in hass.config_entries.async_entries(DOMAIN):
        if e.state is ConfigEntryState.LOADED and (entry_id is None or e.entry_id == entry_id):
            return e
    return None


@websocket_api.websocket_command({
    vol.Required("type"): WS_RADAR,
    vol.Optional("entry_id"): str,
})
@websocket_api.async_response
async def ws_radar(hass: HomeAssistant, connection, msg: dict) -> None:
    """Data pro kartu radaru. Domov bere z Home Assistantu (přesně),
    server ho nevrací (soukromí, viz `app/ha_radar.py`)."""
    entry = _nastaveni(hass, msg.get("entry_id"))
    if entry is None:
        connection.send_error(msg["id"], "nenastaveno", "Spotterra integration is not set up")
        return
    try:
        d = await entry.runtime_data.radar.data()
    except api.RadarNedostupny as exc:
        connection.send_error(msg["id"], str(exc), str(exc))
        return
    except api.SpotterraError as exc:
        connection.send_error(msg["id"], "nedostupne", str(exc))
        return
    connection.send_result(msg["id"], {
        **d,
        "domov": {"lat": hass.config.latitude, "lon": hass.config.longitude},
    })
