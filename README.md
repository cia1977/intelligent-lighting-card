# Intelligens világításvezérlés

**v1.3.0 · Casa Glass**

Casa Glass lámpakártyák arany kiemeléssel. Automatikus elrendezésnél széles nézetben négy oszlop, keskenyebb helyen kettő vagy egy. A kézzel megadott oszlopszám megmarad.

HACS-frissítés után töltsd újra a műszerfalat. A meglévő YAML használható.

## v1.3.0

A HACS-frissítés után töltsd újra a műszerfalat. A kártya jobb alsó sarkában a v1.3.0 jelzés látható. A korábbi YAML-konfiguráció továbbra is használható.

### Lámpák

A felső szűrők csak a láthatóságot változtatják. Az összes lámpa be- és kikapcsolása a kártyán szereplő összes elérhető, eltérő állapotú lámpát célozza, a rejtett sorokat is beleértve. A kijelölés szűréskor megmarad. A közös kapcsolás előtt ellenőrizd a megjelenő névsort. A csoportok kapcsolása a csoport tagjait is érinti. A piros pont elérhetetlen vagy ismeretlen állapotot jelent.

A bekapcsolás óta eltelt időt a Home Assistant által jelentett utolsó állapotváltástól számoljuk. Az **Időzítő · Szabályok** gomb alatt az utolsó 31 nap elérhető előzményei láthatók. Ha a Recorder kevesebb adatot őriz, a kijelzett időpontok hiányosak lehetnek. Az összteljesítmény a világító lámpák beállított névleges értékeit összegzi. Ne add meg egyszerre egy csoport és a tagjai wattértékét.

### Időzítő és szabályok

- Felkapcsolt lámpán a rendszergazda 5, 15, 30 vagy 60 perces lekapcsolást indíthat. A Home Assistant futtatja a késleltetést. Az időzítés a ki- és visszakapcsolás után érvényét veszti. A kijelzés a kártya újratöltésekor eltűnik, miközben az időzítő még futhat. A Home Assistant újraindítása megszakíthatja.
- A szüneteltetéshez nyomd meg az **Automatizálások ellenőrzése** gombot, majd nézd át a listát. Csak az Intelligens világításvezérlés által létrehozott és egy lámpára ellenőrzött aktív szabályok érintettek. A már elindult műveletek befejeződhetnek. A visszakapcsoláshoz használd ugyanazt a böngészőt és felhasználót. Az automatizálás állapota a Home Assistantban marad. Ha törölted a böngészőadatokat, az Automatizálások menüben tudod visszakapcsolni a szabályt.
- Az **Időzítés** lapon az **Égve maradt lámpa távollétkor** szabályhoz válassz telefont. A feltétel a zone.home nulla létszámát ellenőrzi. Az utolsó személy távozása vagy a lámpa felkapcsolása után két percet vár. Csak akkor használd, ha minden lakó helyzete megfelelően követhető.

### Jelenetek és megjelenés

A **Jelenetek** lapon adj meg egy nevet és lámpánként válassz műveletet. Például az Éjszaka jelenethez állítsd a két támogatott lépcsőlámpát 15%-ra, a többit szükség szerint kapcsold le vagy hagyd ki. A mentés nem indítja el a jelenetet. Az indításhoz nyomd meg a nevét és hagyd jóvá a listát.

A **Beállítások** lapon a csillag előresorolja a kedvenceket. A nyilak a kedvenceken és a többi lámpán belül módosítják a sorrendet. A méret és az oszlopszám a rendelkezésre álló helyhez igazodik. A jelenetek és az elrendezés helyben, felhasználónként mentődnek. Más készülékre nem szinkronizálódnak automatikusan.

### Alapfunkciók
A jelenlegi HACS-kártyát bővíti. Az oldalsáv, a műszerfal háttere és a korábbi kártyabeállítások megmaradhatnak. Külön integráció telepítése nem szükséges.

- **Lámpák** – állapotszűrők, egyedi kapcsolás és megerősítéses közös lekapcsolás. A közös gomb a szűrőtől függetlenül a kártya minden bekapcsolt lámpáját érinti, a kijelzett csoportok tagjait is. A három pont a Home Assistant saját lámpabeállításait nyitja meg. A fényerő és a színek az eszköz képességeitől függnek.
- **Időzítés** – a panel rendszergazdaként, megerősítés után új, aktív Home Assistant-automatizálást ment. Válassz lámpát, napokat és indítást. Külön szabály kell a be- és kikapcsoláshoz. A fejléc Automatizálások linkjén ellenőrizd a korábbi szabályokat a duplázás elkerülésére. A panel megnyitása nem módosítja őket.
- **Statisztika** – a Recorder által megőrzött időtartamra számol. A hét hétfőn kezdődik, az időzónát a Home Assistant adja. A hiányos adatsort csillag jelzi. Az ismeretlen állapotú időszakokra nem becsül fogyasztást.
- **Beállítások** – áramdíj és lámpánkénti teljesítmény ezen a böngészőn, felhasználónként. A költség a névleges teljesítmény és az üzemidő szorzatából becsült érték. A díjsávokkal, fényerővel és készenléttel nem számol.

Az időzítéshez használható fix idő, napkelte vagy napnyugta előjeles perceltolással, mozgás, fényérzékelő, időkorlát, telefonos figyelmeztetés és jelenlétszimuláció. A mozgásra kapcsolás önmagában nem kapcsol le. Az időkorlát a kézi felkapcsolásra is vonatkozik. A jelenlétszimulációhoz külön input_boolean segédkapcsoló szükséges. A késleltetett lekapcsolást a Home Assistant újraindítása vagy a szabályok újratöltése megszakíthatja. Az időzítés a Home Assistant konfigurációs API-ját használja.

### Frissítés a korábbi kártyáról

A HACS-ban frissítsd az Intelligens világításvezérlés kártyát, majd töltsd újra az irányítópultot. Ellenőrizd a v1.2.0 feliratot a jobb alsó sarokban. Ha kézzel telepített tesztpéldányt használtál, állítsd vissza a HACS-erőforrást. Csak egy változat legyen betöltve.

Opcionális fénykép a meglévő kártya konfigurációjában, saját azonosítóval és helyi JPG, PNG vagy WebP fájllal. A /local alatti fájlok bejelentkezés nélkül is elérhetőek lehetnek.

```yaml
type: custom:intelligent-lighting-card
photos:
  light.konyha: /local/lampak/konyha.jpg
```

A szimulált ellenőrzés parancsa `node tests/lighting.cjs`. A böngészős teszt a tests/browser.cjs fájlban található. A szimulált Home Assistant a valódi lámpák kapcsolása és szabályok létrehozása nélkül ellenőrzi a kártya működését.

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

## Opcionális sablonok

A kártya Időzítés lapjához nincs szükség sablonra. Ha külön sablonokat szeretnél használni, másold a blueprints könyvtár két YAML-fájlját a /config/blueprints/automation/intelligent_lighting/ mappába. Töltsd újra az automatizmusokat a Fejlesztői eszközök YAML fülén. Az Automatizmusok és jelenetek Sablon-automatizmusok fülén a kívánt sablonból hozz létre automatizmust. A grafikus sablonimporthoz a következő két hivatkozást használhatod:

- [Felkapcsolás sötétedéskor](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fraw.githubusercontent.com%2Fcia1977%2Fintelligent-lighting-card%2Fmain%2Fblueprints%2Fdarkness-on.yaml)
- [Automatikus lekapcsolás](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fraw.githubusercontent.com%2Fcia1977%2Fintelligent-lighting-card%2Fmain%2Fblueprints%2Flight-off.yaml)

- Felkapcsolás sötétedéskor. Lámpánként vagy világításcsoportonként választhatsz napnyugtát eltolással, vagy mért fényerőt. A fényerős mód dél után figyel, és legalább két percig alacsony fényerőt vár. A sikeresen elindult automatizmus azon a helyi napon egyszer kapcsol fel, így egy utána végzett kézi lekapcsolást aznap ez a szabály nem ír felül.
- Automatikus lekapcsolás. Külön, opcionális sablon. A fix időpont, a bekapcsolástól számított késleltetés és a tartós távollét közül választhatsz. A késleltetett lekapcsolás a kézi felkapcsolásra is vonatkozik. A tartós távolléti mód távollétbe váltáskor indul.
- A késleltetéseket a Home Assistant újraindítása vagy az automatizmusok újratöltése megszakítja. A napnyugta- és fix időpont-triggerek a következő ütemezett időpontban futnak. A fényerő csökkenését és a távollétet jelző trigger egy érvénytelen szenzorértéket nem tekint érvényes jelnek.

A kártya telepítése önmagában nem hoz létre és nem engedélyez automatizmust. Először hozz létre egy sötétedési szabályt egy lámpára.

## Ikon és oldalsáv

A kártya fejlécében borostyánszínű lámpaikon jelenik meg. Ha külön irányítópultot adsz az oldalsávhoz, válaszd az `mdi:lightbulb-on-outline` ikont. A kiadási ellenőrzés része az ikon és a jobb alsó sarokban látható verziószám.
