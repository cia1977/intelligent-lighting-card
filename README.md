# Intelligens világításvezérlés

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
