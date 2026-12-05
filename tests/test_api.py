"""Klient integrace Spotterra — testy bez Home Assistantu.

Home Assistant 2026.9 potřebuje Python >= 3.14.2; tyhle testy běží bez něj,
protože veškerá logika, kterou jde zkazit tiše, je v `api.py`. Napojení
na HA (`coordinator.py`, entity) je tenké a tady se NETESTUJE — to je
známá mez, ne opomenutí.
"""
import asyncio
import os
import sys

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..",
                                "custom_components", "spotterra"))

import api  # noqa: E402


class _Odpoved:
    def __init__(self, status, telo):
        self.status = status
        self._telo = telo

    async def json(self):
        if isinstance(self._telo, Exception):
            raise self._telo
        return self._telo

    async def __aenter__(self):
        return self

    async def __aexit__(self, *a):
        return False


class _Session:
    def __init__(self, odpovedi):
        self.odpovedi = list(odpovedi)
        self.volani = []

    def get(self, url, params=None, headers=None, timeout=None):
        self.volani.append({"url": url, "params": dict(params or {}),
                            "headers": dict(headers or {})})
        o = self.odpovedi.pop(0)
        if isinstance(o, Exception):
            raise o
        return o


def _stav(**kw):
    d = {"verze": 1, "nad_domem": 7, "zajimave": 1, "kurzor": 12,
         "udalosti": [], "tiche_hodiny": False}
    d.update(kw)
    return d


def _run(c):
    return asyncio.run(c)


class TestKurzor:
    def test_JADRO_prvni_dotaz_bez_kurzoru(self):
        """Bez `od` server nic nevydá a jen srovná kurzor. Kdyby integrace
        poslala od=0, reproduktor by po restartu HA přečetl celou frontu."""
        s = _Session([_Odpoved(200, _stav(kurzor=12))])
        a = api.SpotterraApi(s, "sp_x", "https://spotterra.com")
        _run(a.stav())
        assert "od" not in s.volani[0]["params"]
        assert a.kurzor == 12

    def test_dalsi_dotaz_s_kurzorem(self):
        s = _Session([_Odpoved(200, _stav(kurzor=12)), _Odpoved(200, _stav(kurzor=14))])
        a = api.SpotterraApi(s, "sp_x", "https://spotterra.com")
        _run(a.stav())
        _run(a.stav())
        assert s.volani[1]["params"] == {"od": "12"}
        assert a.kurzor == 14

    def test_JADRO_chyba_kurzor_neposune(self):
        """Rozbitá odpověď nesmí posunout kurzor přes události, které
        integrace nikdy neviděla."""
        s = _Session([_Odpoved(200, _stav(kurzor=12)),
                      _Odpoved(200, {"verze": 99, "kurzor": 50})])
        a = api.SpotterraApi(s, "sp_x", "https://spotterra.com")
        _run(a.stav())
        with pytest.raises(api.SpotterraError):
            _run(a.stav())
        assert a.kurzor == 12


class TestChyby:
    def test_JADRO_401_je_auth_chyba(self):
        """Zrušený token v nastavení Spotterry → HA musí nabídnout nový
        (reauth), ne donekonečna zkoušet."""
        a = api.SpotterraApi(_Session([_Odpoved(401, {})]), "sp_x", "https://s")
        with pytest.raises(api.SpotterraAuthError):
            _run(a.stav())

    @pytest.mark.parametrize("status", [429, 500, 502, 503])
    def test_ostatni_http_chyby_jsou_docasne(self, status):
        a = api.SpotterraApi(_Session([_Odpoved(status, {})]), "sp_x", "https://s")
        with pytest.raises(api.SpotterraError) as e:
            _run(a.stav())
        assert not isinstance(e.value, api.SpotterraAuthError)

    def test_sit_je_docasna_chyba(self):
        a = api.SpotterraApi(_Session([OSError("dns")]), "sp_x", "https://s")
        with pytest.raises(api.SpotterraError):
            _run(a.stav())

    def test_JADRO_neznama_verze_se_necte_naslepo(self):
        """Senzor se špatným číslem je horší než senzor, který přizná,
        že nerozumí."""
        with pytest.raises(api.SpotterraError):
            api.over_tvar({"verze": 2})

    def test_token_jde_v_hlavicce_ne_v_url(self):
        """Token v URL by skončil v access logu i v historii."""
        s = _Session([_Odpoved(200, _stav())])
        _run(api.SpotterraApi(s, "sp_tajne", "https://s/").stav())
        assert s.volani[0]["headers"]["Authorization"] == "Bearer sp_tajne"
        assert "sp_tajne" not in s.volani[0]["url"]
        assert s.volani[0]["url"] == "https://s/api/ha/v1/stav"


class TestHodnoty:
    def test_dalsi_prulet(self):
        d = _stav(dalsi_prulet={"za_min": 6, "typ": "A388", "typ_nazev": "Airbus A380"})
        assert api.hodnota(d, "dalsi_prulet_min") == 6
        assert api.hodnota(d, "dalsi_prulet_typ") == "Airbus A380"
        assert api.atributy(d, "dalsi_prulet_min")["typ"] == "A388"

    def test_stroj_bez_typu_se_jmenuje_volacim_znakem(self):
        """ADS-B bez typu: místo „Neznámý" volací znak, pak registrace."""
        d = _stav(dalsi_prulet={"za_min": 0, "typ": None, "typ_nazev": None,
                                "volaci_znak": "WZZ84", "hex": "471f6a"},
                  nejzajimavejsi={"typ": None, "registrace": "OK-WIA", "hex": "49d3a1"})
        assert api.hodnota(d, "dalsi_prulet_typ") == "WZZ84"
        assert api.hodnota(d, "nejblizsi_zajimave") == "OK-WIA"
        assert api.hodnota(_stav(dalsi_prulet=None), "dalsi_prulet_typ") is None

    def test_bez_pruletu_neni_nula(self):
        """Žádný přelet = neznámo, ne „za 0 minut"."""
        assert api.hodnota(_stav(dalsi_prulet=None), "dalsi_prulet_min") is None

    def test_iss(self):
        d = _stav(iss={"zacatek": 1_800_000_000, "max_elev": 61, "tts_text": "ISS za 10 min."})
        assert api.hodnota(d, "iss_zacatek") == 1_800_000_000
        assert api.atributy(d, "iss_zacatek")["tts_text"] == "ISS za 10 min."

    def test_zajimave_jako_binarni(self):
        assert api.hodnota(_stav(zajimave=2), "je_zajimave") is True
        assert api.hodnota(_stav(zajimave=0), "je_zajimave") is False

    def test_neznamy_klic_je_chyba_ne_none(self):
        """Překlep v klíči senzoru by jinak tiše ukazoval „neznámo" navždy."""
        with pytest.raises(KeyError):
            api.hodnota(_stav(), "preklep")

    def test_prazdny_stav(self):
        assert api.hodnota(None, "nad_domem") is None
        assert api.atributy(None, "nad_domem") == {}


class TestUdalosti:
    def test_JADRO_zadna_udalost_dvakrat(self):
        """Dvakrát přečtená věta z reproduktoru je chyba, kterou člověk slyší."""
        d = _stav(udalosti=[{"id": 3, "text": "c"}, {"id": 2, "text": "b"},
                            {"id": 3, "text": "c"}])
        assert [u["id"] for u in api.udalosti(d)] == [2, 3]

    def test_prazdne(self):
        assert api.udalosti(None) == []
        assert api.udalosti(_stav()) == []


# ---------------------------------------------------------------- radar (5. 12.)

def _radar_telo(**kw):
    d = {"verze": 1, "ted": 1.0, "dalsi_prulet": None, "zdroje": ["flyitaly"],
         "dosah_nm": 20, "letadla": [
             {"hex": "a1", "lat": 50.10, "lon": 14.40, "vyska_ft": 3000, "na_zemi": False},
             {"hex": "a2", "lat": 50.30, "lon": 14.40, "vyska_ft": 9000, "na_zemi": False},
             {"hex": "g1", "lat": 50.09, "lon": 14.41, "vyska_ft": 0, "na_zemi": True},
         ]}
    d.update(kw)
    return d


class TestRadar:
    def test_JADRO_404_a_409_jsou_nedostupny_radar(self):
        """Vypnutý radar a chybějící domov nejsou výpadek: karta řekne proč
        a zdroj se 10 minut neptá. Kdyby to byla obecná chyba, karta by
        ukazovala „zkouším znovu“ a tlačila by na server po 5 s."""
        for status, duvod in [(404, "vypnuto"), (409, "bez_polohy")]:
            a = api.SpotterraApi(_Session([_Odpoved(status, {})]), "sp_x", "https://s")
            with pytest.raises(api.RadarNedostupny) as e:
                _run(a.radar())
            assert str(e.value) == duvod

    def test_401_je_auth_chyba(self):
        a = api.SpotterraApi(_Session([_Odpoved(401, {})]), "sp_x", "https://s")
        with pytest.raises(api.SpotterraAuthError):
            _run(a.radar())

    def test_503_je_docasna(self):
        a = api.SpotterraApi(_Session([_Odpoved(503, {})]), "sp_x", "https://s")
        with pytest.raises(api.SpotterraError) as e:
            _run(a.radar())
        assert not isinstance(e.value, api.RadarNedostupny)

    def test_token_v_hlavicce(self):
        s = _Session([_Odpoved(200, _radar_telo())])
        _run(api.SpotterraApi(s, "sp_x", "https://s").radar())
        assert s.volani[0]["url"] == "https://s/api/ha/v1/radar"
        assert s.volani[0]["headers"]["Authorization"] == "Bearer sp_x"
        assert "sp_x" not in s.volani[0]["url"]

    def test_neznama_verze_radaru(self):
        with pytest.raises(api.SpotterraError):
            api.over_tvar_radaru(_radar_telo(verze=2))

    def test_rozbite_body_se_zahodi(self):
        d = api.over_tvar_radaru(_radar_telo(letadla=[
            {"hex": "ok", "lat": 1.0, "lon": 2.0}, {"hex": "x", "lat": None, "lon": 2.0},
            {"lat": 1, "lon": 2}, "nesmysl"]))
        assert [a["hex"] for a in d["letadla"]] == ["ok"]


class TestGeo:
    def test_JADRO_jen_ve_vzduchu_nejblizsi_prvni(self):
        """Letadlo na zemi u letiště by v automatizaci „letadlo nad
        domem“ spouštělo zónu celý den."""
        out = api.geo_vyber(_radar_telo(), 50.10, 14.40)
        assert [a["hex"] for a in out] == ["a1", "a2"]
        assert out[0]["km"] == 0.0 and 21 < out[1]["km"] < 23

    def test_strop(self):
        d = _radar_telo(letadla=[{"hex": f"h{i}", "lat": 50 + i / 100, "lon": 14.0,
                                  "na_zemi": False} for i in range(40)])
        out = api.geo_vyber(d, 50.0, 14.0)
        assert len(out) == api.GEO_MAX and out[0]["hex"] == "h0"

    def test_atributy_metricky(self):
        at = api.geo_atributy({"hex": "a1", "vyska_ft": 10000, "rychlost_kt": 250})
        assert at["vyska_m"] == 3048 and at["rychlost_kmh"] == 463

    def test_vzdalenost(self):
        # Praha–Brno vzdušnou čarou ~185 km.
        assert 180 < api.vzdalenost_km(50.08, 14.42, 49.20, 16.61) < 190
