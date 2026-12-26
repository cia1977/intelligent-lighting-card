# Intelligens világításvezérlés

## v1.1.0 – tesztváltozat

A jelenlegi HACS-kártyát bővíti. Az oldalsáv, a műszerfal háttere és a korábbi kártyabeállítások megmaradhatnak. Külön integráció telepítése nem szükséges.

- **Lámpák** – állapotszűrők, egyedi kapcsolás és megerősítéses közös lekapcsolás. A közös gomb a szűrőtől függetlenül a kártya minden bekapcsolt lámpáját érinti, a kijelzett csoportok tagjait is. A három pont a Home Assistant saját lámpabeállításait nyitja meg. A fényerő és a színek az eszköz képességeitől függnek.
- **Időzítés** – a panel rendszergazdaként, megerősítés után új, aktív Home Assistant-automatizálást ment. Válassz lámpát, napokat és indítást. Külön szabály kell a be- és kikapcsoláshoz. A fejléc Automatizálások linkjén ellenőrizd a korábbi szabályokat a duplázás elkerülésére. A panel megnyitása nem módosítja őket.
- **Statisztika** – a Recorder által megőrzött időtartamra számol. A hét hétfőn kezdődik, az időzónát a Home Assistant adja. A hiányos adatsort csillag jelzi. Az ismeretlen állapotú időszakokra nem becsül fogyasztást.
- **Beállítások** – áramdíj és lámpánkénti teljesítmény ezen a böngészőn, felhasználónként. A költség a névleges teljesítmény és az üzemidő szorzatából becsült érték. A díjsávokkal, fényerővel és készenléttel nem számol.

Az időzítéshez használható fix idő, napkelte vagy napnyugta előjeles perceltolással, mozgás, fényérzékelő, időkorlát, telefonos figyelmeztetés és jelenlétszimuláció. A mozgásra kapcsolás önmagában nem kapcsol le. Az időkorlát a kézi felkapcsolásra is vonatkozik. A jelenlétszimulációhoz külön input_boolean segédkapcsoló szükséges. A késleltetett lekapcsolást a Home Assistant újraindítása vagy a szabályok újratöltése megszakíthatja. Az időzítés a Home Assistant konfigurációs API-ját használja.

### Kipróbálás a kiadás előtt

Mentsd el az irányítópultot és a jelenlegi erőforrás URL-jét. Az ág JS-fájlját másold a config/www mappába intelligent-lighting-card-test.js néven. A meglévő kártya erőforrásának URL-jét ideiglenesen cseréld erre a címre `/local/intelligent-lighting-card-test.js?v=1.1.0`, majd töltsd újra a böngészőt. Egyidejűleg csak egy változat legyen betöltve. Visszaállításhoz állítsd vissza a korábbi URL-t és töltsd újra az oldalt. A mentett automatizálások ettől függetlenül megmaradnak.

Opcionális fénykép a meglévő kártya konfigurációjában, saját azonosítóval és helyi JPG, PNG vagy WebP fájllal. A /local alatti fájlok bejelentkezés nélkül is elérhetőek lehetnek.

```yaml
type: custom:intelligent-lighting-card
photos:
  light.konyha: /local/lampak/konyha.jpg
```

A szimulált ellenőrzés parancsa `node tests/lighting.cjs`. A tényleges megjelenés és mentés ellenőrzése Home Assistantban még hátravan.

Áttetsző, sötét Home Assistant-kártya a meglévő műszerfalháttér fölé. Alapból az elérhető világítási entitásokból tölti be a lámpákat, beleértve a Home Assistantban létrehozott világításcsoportokat. A neveik a Home Assistantból érkeznek. A kézi kapcsolás a kártyáról érhető el, az ütemezés natív Home Assistant-automatizmus.

## Kártya telepítése

A Home Assistantban nyisd meg a **Beállítások → Marketplace → ⋮ → Egyéni tárolók** menüt. Add hozzá a `https://github.com/cia1977/intelligent-lighting-card` címet **Irányítópult** kategóriában, majd telepítsd az **Intelligens világításvezérlés** kártyát. A kártyát a Marketplace-ről telepítve ellenőrizd a JavaScript-modul betöltését az irányítópult erőforrásai között.

Azonnali kézi telepítéshez töltsd fel az intelligent-lighting-card.js fájlt a /config/www/ mappába. Műszerfalerőforrásként add hozzá a /local/intelligent-lighting-card.js?v=1 URL-t JavaScript-modul típusban. Ha módosítod a fájlt, növeld az URL végén a verziót, majd töltsd újra az oldalt.

A három műszerfal mindegyikének Világítás nézetébe ugyanazt a kártyát illesztheted:

```yaml
type: custom:intelligent-lighting-card
```

Ha csak meghatározott lámpákat akarsz látni az adott nézetben:

```yaml
type: custom:intelligent-lighting-card
title: Lépcső
entities:
  - light.lepcso_hue_white_lamp_1
  - light.lepcso_hue_white_lamp_2
```

A háttérképet az irányítópult nézete adja. A kártya áttetsző felülete a meglévő hátteret használja.

## Automatizmusok

Másold a blueprints könyvtár két YAML-fájlját a /config/blueprints/automation/intelligent_lighting/ mappába. Töltsd újra az automatizmusokat a Fejlesztői eszközök YAML fülén. Az Automatizmusok és jelenetek Sablon-automatizmusok fülén a kívánt sablonból hozz létre automatizmust. A grafikus sablonimporthoz a következő két hivatkozást használhatod:

- [Felkapcsolás sötétedéskor](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fraw.githubusercontent.com%2Fcia1977%2Fintelligent-lighting-card%2Fmain%2Fblueprints%2Fdarkness-on.yaml)
- [Automatikus lekapcsolás](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fraw.githubusercontent.com%2Fcia1977%2Fintelligent-lighting-card%2Fmain%2Fblueprints%2Flight-off.yaml)

- Felkapcsolás sötétedéskor. Lámpánként vagy világításcsoportonként választhatsz napnyugtát eltolással, vagy mért fényerőt. A fényerős mód dél után figyel, és legalább két percig alacsony fényerőt vár. A sikeresen elindult automatizmus azon a helyi napon egyszer kapcsol fel, így egy utána végzett kézi lekapcsolást aznap ez a szabály nem ír felül.
- Automatikus lekapcsolás. Külön, opcionális sablon. A fix időpont, a bekapcsolástól számított késleltetés és a tartós távollét közül választhatsz. A késleltetett lekapcsolás a kézi felkapcsolásra is vonatkozik. A tartós távolléti mód távollétbe váltáskor indul.
- A késleltetéseket a Home Assistant újraindítása vagy az automatizmusok újratöltése megszakítja. A napnyugta- és fix időpont-triggerek a következő ütemezett időpontban futnak. A fényerő csökkenését és a távollétet jelző trigger egy érvénytelen szenzorértéket nem tekint érvényes jelnek.

A kártya telepítése önmagában nem hoz létre és nem engedélyez automatizmust. Először hozz létre egy sötétedési szabályt egy lámpára.

## Verziózás

Minden kiadásnál frissítsd az `intelligent-lighting-card.js` fájl `lightingVersion` értékét, és ugyanazzal a `v` előtagos címkével hozd létre a GitHub-kiadást. A kártya a saját betöltött verzióját mutatja a jobb alsó sarokban.

## Ikon és oldalsáv

A kártya fejlécében borostyánszínű lámpaikon jelenik meg. Ha külön irányítópultot adsz az oldalsávhoz, válaszd az `mdi:lightbulb-on-outline` ikont. A kiadási ellenőrzés része az ikon és a jobb alsó sarokban látható verziószám.
