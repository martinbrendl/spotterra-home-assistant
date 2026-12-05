# Spotterra pro Home Assistant

**Co letí nad tvým domem — jako senzory v Home Assistantu.**

[Spotterra](https://spotterra.com/?utm_source=github&utm_campaign=ha) hlídá oblohu nad tvým místem: kolik letadel
je v okruhu, které z nich stojí za pohled (vzácný typ, vojenský transport,
stroj, který ti chybí ve sbírce), kdy ti něco přeletí nad hlavou a kdy jde
ISS. Tahle integrace to přenese do Home Assistantu — na ovládací panel,
do automatizací a (s Pro) i do reproduktoru.

<p align="center"><img src="https://raw.githubusercontent.com/martinbrendl/spotterra-home-assistant/main/images/radar-kokpit.png" alt="Karta Spotterra Radar: letadla kolem domu na displeji jako v kokpitu" width="420"></p>

> *English: Spotterra integration for Home Assistant — aircraft overhead,
> the next visible flyover, ISS passes, spoken alerts and a free
> cockpit-style radar card with aircraft on the map. Quick start in
> English is at the bottom.*

---

## Co to umí

- **Letadla nad domem** — počet v okruhu a seznam deseti nejbližších
  (volací znak, typ, registrace, vzdálenost, výška).
- **Zajímavá letadla** — vzácné typy, vojenské stroje, wishlist a typy,
  které ještě nemáš ve sbírce.
- **Příští přelet** — za kolik minut uvidíš další stroj a co to bude
  („Airbus A380", ne „A388"). Řadí se podle **času**, ne vzdálenosti:
  letadlo 5 km daleko, které odlétá, už nestihneš; 25 km daleko, které
  míří k tobě, máš za pár minut nad hlavou.
- **Radar jako v kokpitu (zdarma)** — karta `custom:spotterra-radar`:
  letadla kolem domu na navigačním displeji dopravního letadla, se stopami,
  vektory, letovými hladinami a purpurovou čárou k příštímu přeletu.
- **Letadla na mapě (zdarma)** — 15 nejbližších strojů jako entity
  `geo_location`, takže je ukáže vestavěná karta Mapa a dají se použít
  ve spouštěči zóny („letadlo vletělo nad zahradu“).
- **ISS** — začátek příštího viditelného průletu a jeho výška nad obzorem.
- **„Stojí za to jít ven"** — binární senzor pro automatizace
  (rozsviť lampičku, pošli notifikaci na hodinky…).
- **Hlášení do reproduktoru (Pro)** — hotová věta ve tvém jazyce
  s typem letadla a časem přeletu, připravená pro TTS.

## Co potřebuješ

- Home Assistant 2025.1 nebo novější a [HACS](https://hacs.xyz).
- Účet na [spotterra.com](https://spotterra.com/?utm_source=github&utm_campaign=ha) s nastaveným domovem
  (místo, odkud spotuješ — v Nastavení). Senzory fungují i v bezplatném účtu, hlášení do
  reproduktoru jsou součástí Spotterra Pro.

## Instalace

1. **HACS → ⋮ → Vlastní repozitáře.** Vlož
   `https://github.com/martinbrendl/spotterra-home-assistant`, typ
   **Integrace**, a klikni na *Přidat*.
2. V HACS vyhledej **Spotterra**, klikni na *Stáhnout* a **restartuj
   Home Assistant**.
3. Ve Spotterře otevři **Nastavení → Účet → Integrace Home Assistant →
   Vytvořit token**. Token se ukáže jen jednou — zkopíruj si ho.
4. V Home Assistantu: **Nastavení → Zařízení a služby → Přidat integraci
   → Spotterra**, vlož token a potvrď. Integrace token hned ověří
   a zařízení pojmenuje podle tvého domova.

Hotovo — za půl minuty uvidíš první hodnoty.

## Entity

`…` na začátku ID je název tvého místa (třeba `sensor.praha_6_letadla_nad_domem`).

| entita | co ukazuje |
|---|---|
| `sensor.…_letadla_nad_domem` | počet letadel v okruhu; v atributu `letadla` prvních deset |
| `sensor.…_zajimava_letadla` | kolik z nich stojí za pohled |
| `sensor.…_pristi_prelet_za` | za kolik minut uvidíš další stroj (0 = právě teď) |
| `sensor.…_pristi_prelet_stroj` | co to bude; v atributech volací znak, výška, směr, elevace |
| `sensor.…_nejzajimavejsi_ted` | nejzajímavější stroj v okruhu |
| `sensor.…_pristi_prulet_iss` | začátek příštího viditelného průletu ISS; v atributech věta pro reproduktor |
| `sensor.…_vyska_pristiho_pruletu_iss` | nejvyšší bod průletu nad obzorem (°) |
| `binary_sensor.…_nad_domem_je_neco_zajimaveho` | zapnuto, když je v okruhu něco zajímavého |
| `binary_sensor.…_tiche_hodiny` | běží tiché hodiny nastavené ve Spotterře |
| `event.…_hlaseni` | poslední hlášení (Pro) |
| `geo_location.spotterra_<hex>` | letadlo na mapě (15 nejbližších ve vzduchu); atributy `volaci_znak`, `typ_nazev`, `vyska_m`, `rychlost_kmh`, `zajimave` |

ISS senzor ukazuje *Neznámý*, když v příštích 36 hodinách není žádný
viditelný průlet nad 30° — ISS má viditelná období jen několik týdnů
v kuse, mezi nimi je to normální.

## Ovládací panel

V [`dashboards/spotterra.yaml`](dashboards/spotterra.yaml) je hotový panel
jen z vestavěných karet (nic dalšího z HACS nepotřebuje): počty, příští
přelet, tabulka strojů v okruhu, nejzajímavější stroj, ISS a graf dne.

1. **Nastavení → Ovládací panely → Přidat ovládací panel → Nový od nuly.**
2. Otevři ho, vpravo nahoře **✏️ → ⋮ → Editor YAML**, vlož obsah souboru.
3. Nahraď všechny výskyty `domov` názvem svého místa z ID entit
   (např. `praha_6`) a ulož.

## Radar (zdarma)

<p><img src="https://raw.githubusercontent.com/martinbrendl/spotterra-home-assistant/main/images/radar-detail.png" alt="Klepnutí na letadlo ukáže výšku, rychlost, směr a výšku nad obzorem" width="380"> <img src="https://raw.githubusercontent.com/martinbrendl/spotterra-home-assistant/main/images/radar-spotterra-vysec.png" alt="Vzhled Spotterra v tmavém tématu, režim výseč s výhledem na východ" width="380"></p>

Radar je vidět hned po nastavení integrace: v postranním menu přibude
položka **Radar** s radarem přes celou stránku (od verze 0.2.1). Kdo ji
nechce, skryje ji jako každou položku menu (podržet název Home Assistant
nahoře v menu → zaškrtnout, co ukázat).

Do vlastního ovládacího panelu si kartu přidáš taky, integrace ji přinese
sama a nic dalšího z HACS nepotřebuje: **Upravit ovládací panel → Přidat
kartu → Spotterra Radar**, nebo v YAML:

```yaml
type: custom:spotterra-radar
vzhled: kokpit        # kokpit | spotterra (barvy podle tématu HA)
rezim: kruh           # kruh = celá růžice, vysec = výhled jedním směrem
dosah_nm: 20          # 5 | 10 | 20 | 30
sever_nahore: true
natoceni: 180         # azimut tvého výhledu pro výseč (např. z okna na jih)
jednotky: letecke     # letecke (NM, ft, FL) | metricke (km, m)
provoz_na_zemi: false
```

- Uprostřed je tvůj dům podle polohy v Home Assistantu. Oranžové
  letadlo je zajímavé (vzácný typ, wishlist, chybí ve sbírce), purpurové
  je příští přelet a čára vede k místu, kde bude nejblíž.
- Klepnutí na letadlo ukáže výšku, rychlost, směr a výšku nad obzorem.
- Karta se ptá jen když je vidět (zavřený tablet nic nestojí) a tři
  otevřené tablety stojí jeden dotaz na server.
- **Recorder:** pozice letadel se mění každých 20 s. Jestli nechceš
  mít historii letadel v databázi, vyřaď je:

  ```yaml
  recorder:
    exclude:
      entity_globs:
        - geo_location.spotterra_*
  ```

- **Spouštěč zóny:** udělej zónu nad domem s poloměrem aspoň 3 km
  (letadlo urazí za 20 s i kilometr) a jako zdroj vyber `spotterra`.

## Hlásič do reproduktoru (Pro)

Importuj blueprint:

[![Otevřít v Home Assistantu](https://my.home-assistant.io/badges/blueprint_import.svg)](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fgithub.com%2Fmartinbrendl%2Fspotterra-home-assistant%2Fblob%2Fmain%2Fblueprints%2Fautomation%2Fspotterra%2Fhlasic.yaml)

…a vyber hlasovou službu a reproduktor. Umí hlásit jen když je někdo doma,
po hlášení vrátí hlasitost, jak byla, a drží rozestup mezi hlášeními.

- **Tiché hodiny se nastavují ve Spotterře** (Nastavení → Notifikace),
  ne v Home Assistantu — jinak by telefon mlčel a reproduktor hlásil.
- **Staré hlášení se neřekne.** Když byl Home Assistant offline, po
  startu neohlásí letadlo, které už dávno přeletělo (limit 15 minut).
- Vlastní automatizace můžeš postavit nad událostí `spotterra_udalost`;
  hotová věta je v `trigger.event.data.tts_text`.

## Příklad automatizace

Rozsviť lampu na zahradě, když letí něco zajímavého a je tma:

```yaml
automation:
  - alias: "Spotterra: něco zajímavého nad domem"
    triggers:
      - trigger: state
        entity_id: binary_sensor.domov_nad_domem_je_neco_zajimaveho
        to: "on"
    conditions:
      - condition: sun
        after: sunset
    actions:
      - action: light.turn_on
        target:
          entity_id: light.zahrada
```

## Soukromí a provoz

- Integrace se jednou za 30 sekund zeptá serveru Spotterry krátkým
  dotazem — žádné trvalé spojení.
- Token jde v hlavičce `Authorization`, nikdy v adrese. Zrušit ho můžeš
  kdykoli ve Spotterře; Home Assistant si pak řekne o nový a entity zůstanou.
- Poloha se z Home Assistantu nikam neposílá — Spotterra počítá z domova,
  který máš nastavený u sebe v účtu.

## Problémy

- **„Neplatný token"** — vytvoř ve Spotterře nový; Home Assistant sám
  nabídne opětovné ověření a nový token jen vložíš. Entity zůstanou.
- **Všechno ukazuje 0** — zkontroluj, že máš ve Spotterře nastavený domov.
- **Radar píše „nastav domov“** — totéž: radar bere okruh z domova ve
  Spotterře, kreslí ho kolem polohy z Home Assistantu.
- **Karta Spotterra Radar v nabídce chybí** — restartuj Home Assistant
  a obnov stránku (Ctrl+F5); karta se načítá s integrací.
- Chyby a nápady: [Issues](https://github.com/martinbrendl/spotterra-home-assistant/issues).

---

## Quick start (English)

<p><img src="https://raw.githubusercontent.com/martinbrendl/spotterra-home-assistant/main/images/radar-mobil-en.png" alt="Spotterra Radar card on a phone, English" width="300"></p>

1. **HACS → ⋮ → Custom repositories** → add
   `https://github.com/martinbrendl/spotterra-home-assistant` as
   *Integration*, download **Spotterra** and restart Home Assistant.
2. In Spotterra: **Settings → Account → Home Assistant integration →
   Create token** (shown once).
3. In Home Assistant: **Settings → Devices & services → Add integration →
   Spotterra**, paste the token.

You get sensors for aircraft in range, interesting aircraft, the next
visible flyover (sorted by *time*, not distance), the next visible ISS pass,
a binary sensor for automations and — with Spotterra Pro — spoken alerts via
the included blueprint. Free for everyone: the **Spotterra Radar** card
(`type: custom:spotterra-radar`, a cockpit-style navigation display around
your home, also as a full-page **Radar** item in the sidebar from 0.2.1) and `geo_location` entities for the 15 nearest aircraft (Map card,
zone triggers; exclude `geo_location.spotterra_*` from the recorder if you
don't want their history). A ready-made dashboard is in
[`dashboards/spotterra.yaml`](dashboards/spotterra.yaml) (replace `domov`
with your entity prefix).

Data: aircraft positions come from FlyItaly and adsb.lol (ODbL), satellite
orbits from CelesTrak.

## Licence

[PolyForm Noncommercial 1.0.0](LICENSE) — pro osobní a nekomerční použití
zdarma: používej, upravuj a sdílej dál (s touto licencí a uvedením autora).
**Komerční použití není dovoleno** — kdo o něj stojí, ozvi se na
info@spotterra.com.

*License: PolyForm Noncommercial 1.0.0 — free for personal and other
noncommercial use; commercial use requires a separate agreement.*
