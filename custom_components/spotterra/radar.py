"""Zdroj dat radaru — BEZ importu Home Assistantu (testuje se pytestem).

Ptají se dva: karta radaru přes websocket (po 5 s, JEN když ji má
někdo otevřenou) a entity `geo_location` (po 20 s). Oba jdou přes tenhle
zdroj, takže tři otevřené tablety a mapa stojí jeden dotaz na server
za 4 s, ne čtyři.

Když radar na serveru není (vypnutý, nebo chybí domov), zdroj si to
pamatuje 10 minut a server neotravuje. Senzory integrace jedou dál,
radar je doplněk.
"""
from __future__ import annotations

import asyncio
import time

try:
    from . import api
except ImportError:  # testy bez balíčku
    import api  # type: ignore[no-redef]

CACHE_S = 4.0
NEDOSTUPNY_S = 600.0


class RadarZdroj:
    def __init__(self, klient, hodiny=time.monotonic) -> None:
        self._klient = klient
        self._hodiny = hodiny
        self._data: dict | None = None
        self._kdy = -1e9
        self._nedostupny: tuple[float, str] | None = None
        self._zamek = asyncio.Lock()

    async def data(self) -> dict:
        """Poslední odpověď mladší než 4 s, jinak nový dotaz.

        Vyhazuje `api.RadarNedostupny` (karta ukáže proč) nebo
        `api.SpotterraError` (karta zkusí znovu)."""
        async with self._zamek:
            ted = self._hodiny()
            if self._nedostupny and ted - self._nedostupny[0] < NEDOSTUPNY_S:
                raise api.RadarNedostupny(self._nedostupny[1])
            if self._data is not None and ted - self._kdy < CACHE_S:
                return self._data
            try:
                d = await self._klient.radar()
            except api.RadarNedostupny as exc:
                self._nedostupny = (ted, str(exc))
                self._data = None
                raise
            self._nedostupny = None
            self._data, self._kdy = d, ted
            return d
