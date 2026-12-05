"""Zdroj dat radaru (`radar.py`) — sdílená cache a paměť nedostupnosti.

Proč to hlídat: karta na třech tabletech a entity `geo_location` se ptají
nezávisle. Bez sdílené cache by každý tablet stál dotaz po 5 s; bez paměti
nedostupnosti by vypnutý radar (404) dostával dotaz po 5 s od každé
instalace HA donekonečna.

Sabotáže ověřené 5. 12.: cache pryč → `test_JADRO_sdilena_cache`;
paměť nedostupnosti pryč → `test_JADRO_nedostupny_se_10_minut_neptá`;
nedostupnost bez vypršení → `test_po_10_minutach_znovu`. V `test_api.py`:
404 jako obecná chyba → `test_JADRO_404_a_409_jsou_nedostupny_radar`;
filtr „na zemi“ v `geo_vyber` pryč → `test_JADRO_jen_ve_vzduchu_nejblizsi_prvni`.
"""
import asyncio
import os
import sys

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..",
                                "custom_components", "spotterra"))

import api  # noqa: E402
import radar  # noqa: E402


class _Klient:
    def __init__(self, *odpovedi):
        self.odpovedi = list(odpovedi)
        self.volani = 0

    async def radar(self):
        self.volani += 1
        o = self.odpovedi.pop(0) if len(self.odpovedi) > 1 else self.odpovedi[0]
        if isinstance(o, Exception):
            raise o
        return o


class _Hodiny:
    def __init__(self):
        self.t = 1000.0

    def __call__(self):
        return self.t


def _run(c):
    return asyncio.run(c)


def test_JADRO_sdilena_cache():
    k, h = _Klient({"verze": 1, "letadla": []}), _Hodiny()
    z = radar.RadarZdroj(k, h)

    async def tri():
        await z.data()
        h.t += 2
        await z.data()
        h.t += 1.5
        await z.data()
    _run(tri())
    assert k.volani == 1
    h.t += 1
    _run(z.data())
    assert k.volani == 2


def test_JADRO_nedostupny_se_10_minut_neptá():
    k, h = _Klient(api.RadarNedostupny("vypnuto")), _Hodiny()
    z = radar.RadarZdroj(k, h)
    for _ in range(5):
        with pytest.raises(api.RadarNedostupny) as e:
            _run(z.data())
        assert str(e.value) == "vypnuto"
        h.t += 60
    assert k.volani == 1


def test_po_10_minutach_znovu():
    k, h = _Klient(api.RadarNedostupny("bez_polohy"), {"verze": 1, "letadla": []}), _Hodiny()
    z = radar.RadarZdroj(k, h)
    with pytest.raises(api.RadarNedostupny):
        _run(z.data())
    h.t += radar.NEDOSTUPNY_S + 1
    assert _run(z.data()) == {"verze": 1, "letadla": []}
    assert k.volani == 2


def test_docasna_chyba_se_nepamatuje():
    """503 nebo síť: karta zkusí za 5 s znovu, nečeká 10 minut."""
    k, h = _Klient(api.SpotterraError("http_503"), {"verze": 1, "letadla": []}), _Hodiny()
    z = radar.RadarZdroj(k, h)
    with pytest.raises(api.SpotterraError):
        _run(z.data())
    h.t += 5
    assert _run(z.data())["verze"] == 1
