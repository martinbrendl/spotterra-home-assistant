"""Letadla na mapě Home Assistantu: entity `geo_location` (5. 12. 2026).

Vestavěná mapová karta je ukáže bez nastavování a spouštěč
`geo_location` umí „letadlo vletělo do zóny“. Zdroj se jmenuje
`spotterra`, entity `geo_location.spotterra_<hex>`, takže je jde
z recorderu vyřadit jedním vzorem (README).

Jen patnáct nejbližších letadel ve vzduchu (`api.GEO_MAX`) a krok 20 s.
Každá změna entity je řádek v databázi HA; tohle je kompromis mezi
mapou, spouštěčem zóny (20 s × 250 kt = 2,6 km, zóna 3 km to chytí)
a velikostí databáze.

Entity nemají `unique_id`: jsou přechodné jako zemětřesení v USGS
feedu a nemají co dělat v registru entit.
"""
from __future__ import annotations

import logging
from datetime import timedelta

from homeassistant.components.geo_location import GeolocationEvent
from homeassistant.const import UnitOfLength
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed

from . import api
from .const import DOMAIN, GEO_INTERVAL_S

_LOGGER = logging.getLogger(__name__)


async def async_setup_entry(hass: HomeAssistant, entry, async_add_entities: AddEntitiesCallback) -> None:
    zdroj = entry.runtime_data.radar

    async def _nacti() -> list[dict]:
        try:
            d = await zdroj.data()
        except api.RadarNedostupny:
            # Vypnutý radar nebo chybí domov: mapa prázdná, nic nepadá.
            return []
        except api.SpotterraError as exc:
            raise UpdateFailed(str(exc)) from exc
        return api.geo_vyber(d, hass.config.latitude, hass.config.longitude)

    koordinator = DataUpdateCoordinator(
        hass, _LOGGER, name=f"{DOMAIN}_geo", config_entry=entry,
        update_interval=timedelta(seconds=GEO_INTERVAL_S), update_method=_nacti,
    )
    zive: dict[str, LetadloNaMape] = {}

    @callback
    def _srovnej() -> None:
        data = koordinator.data or []
        nove = {a["hex"]: a for a in data}
        for hex_, ent in list(zive.items()):
            if hex_ not in nove:
                zive.pop(hex_)
                hass.async_create_task(ent.async_remove(force_remove=True))
        pridat = []
        for hex_, a in nove.items():
            if hex_ in zive:
                zive[hex_].obnov(a)
            else:
                zive[hex_] = LetadloNaMape(a)
                pridat.append(zive[hex_])
        if pridat:
            async_add_entities(pridat)

    entry.async_on_unload(koordinator.async_add_listener(_srovnej))
    await koordinator.async_refresh()
    _srovnej()


class LetadloNaMape(GeolocationEvent):
    _attr_should_poll = False
    _attr_source = DOMAIN
    _attr_icon = "mdi:airplane"
    _attr_unit_of_measurement = UnitOfLength.KILOMETERS
    _attr_attribution = "Data: Spotterra · FlyItaly · adsb.lol (ODbL)"

    def __init__(self, a: dict) -> None:
        self.entity_id = f"geo_location.{DOMAIN}_{a['hex']}"
        self._nastav(a)

    def _nastav(self, a: dict) -> None:
        self._attr_name = api.nazev_letadla(a)
        self._attr_latitude = a["lat"]
        self._attr_longitude = a["lon"]
        self._attr_distance = a.get("km")
        self._attr_extra_state_attributes = api.geo_atributy(a)
        self._attr_icon = "mdi:star-circle" if a.get("zajimave") else "mdi:airplane"

    @callback
    def obnov(self, a: dict) -> None:
        self._nastav(a)
        if self.hass is not None:
            self.async_write_ha_state()
