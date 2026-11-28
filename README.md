# CookAI · Cuina, rebost i planificació

Millora de l’aplicació existent, amb el nom **CookAI** conservat. Branques de revisió abans de producció; cap canvi de domini, comptes o configuració comercial.

## Executar

Node 22 o superior. `npm ci`, `npm start`, `npm test`. Aplicació a http://localhost:3000. Si l’entorn remot obliga a utilitzar el seu proxy HTTP, executa amb Node 24 i `NODE_USE_ENV_PROXY=1 npm start` (només per al desenvolupament en aquest entorn; no cal a Vercel).

## Funcionalitats

- Cerca real a TheMealDB; traducció d’ingredients habituals CA/ES/EN. Brave opcional per ampliar la descoberta web.
- Coincidències prioritzades o filtres estrictes «Algun/Tots», categoria, rebost, temps i dificultat coneguts. Mai s’infereix el compliment d’un filtre a partir d’un snippet.
- Favorites i adaptació orientativa, mode cuina amb instruccions originals, temporitzador persistent i ajust de quantitats/racions.
- Planificació setmanal per esmorzar/dinar/sopar, edició de dia, àpat i racions.
- Compra independent amb edició, marcatge i còpia. Generació de compra del planificador, excloent els ingredients del rebost i evitant duplicar entrades idèntiques del mateix àpat.
- Rebost amb quantitat i dates anotades; exportació i importació combinada.
- Nutrició per ració amb origen explícit. Sense dades fiables no es generen calories. Les anotacions manuals requereixen font/mètode i es marquen com a estimacions. Els totals de planificació indiquen la cobertura de cada nutrient i sumen racions planificades, no consum personal.
- Tema clar/fosc, navegació mòbil, PWA amb app shell offline. Les cerques necessiten Internet.

## Fonts i límits de cobertura

TheMealDB ofereix un catàleg limitat, principalment en anglès, i no aporta temps, racions o nutrició a totes les receptes. La clau de desenvolupament `1` no equival a una llicència universal: revisar les condicions abans d’una distribució en app stores o d’un ús més ampli. https://www.themealdb.com/api.php

La cerca «galtes de porc» no té cobertura garantida sense una font més àmplia. No s’afegeixen receptes de demostració. Configureu `BRAVE_API_KEY` (o l’alias anterior `BRAVE_SEARCH_API_KEY`) al servidor Vercel i confirmeu quota/preu amb el titular abans d’activar-ne l’ús. Sense clau, es retorna l’estat `not_configured`. No exposeu la clau al navegador.

Brave retorna enllaços; només si un resultat inclou un objecte schema.org Recipe amb `recipeIngredient` i `recipeInstructions` explícits es converteix en una recepta estructurada. Els formats parcials continuen com a enllaços sense filtres verificats. Aquesta conversió és defensiva i **no està validada amb una resposta Brave en directe** perquè no hi ha clau disponible. No s’extreuen webs arbitràries ni es generen ingredients. Les imatges web externes s’ometen si no hi ha drets confirmats. https://api-dashboard.search.brave.com/api-reference/web/search/get

## Ecosistema

`lib/commerce.js` és una capa separada, reutilitzable, amb Storefront GraphQL 2026-07 de Shopify. Consulta només `tag:cuina`, filtra `availableForSale`, imatge i URL pública vàlida. No envia dades de la cuina ni credencials Admin. L’endpoint `api/products.js` falla de manera independent i retorna una llista buida quan la botiga està tancada. Comprovat el 28/11/2026: Lumelvi retorna **Online Store channel is locked**, i no hi ha encara col·lecció Cuina a les dades consultades. Cap producte, col·lecció, descompte ni configuració de Shopify ha estat modificat.

Només es mostren fins a dos estris rellevants per recepta; preus actuals i enllaç al producte. No s’implementa un carretó fictici. Els enllaços porten UTM genèrics. No s’activa analítica no essencial. https://shopify.dev/docs/api/storefront/2026-07

Liftid s’enllaça a l’URL actual coneguda de Gymvo, sense canvi de domini ni dades compartides. No s’han modificat aquestes altres aplicacions.

## Dades i migració

Es mantenen les claus `cookai3_*` i els formats anteriors `cookai2_*` i `cookai_real_*`. La migració no esborra claus antigues ni substitueix el rebost v3 existent. El planificador desa una còpia de la recepta triada. Importar combina dades; conserva les preferències actuals i demana confirmació. Exporta abans de canviar de domini: localStorage i la instal·lació PWA són específics de cada origen.

## Seguretat i producció

CSP sense JavaScript inline, capçaleres de seguretat, validació de còpies i URLs, mètodes GET explícits, peticions externes a destinacions fixes. Límit antiabús de 30 cerques/minut/IP **per instància**: no és una quota distribuïda; configurar Firewall de Vercel si cal. No es cachegen peticions API al service worker. No hi ha analítica ni autenticació/BD nova.

## SEO i disseny

Canonical, Open Graph, robots i sitemap de les pàgines públiques reals. No es creen milers de fitxes buides ni Recipe JSON-LD fals. Les fitxes individuals indexables i dades estructurades amb drets de publicació queden pendents d’una font persistent adequada. Paleta càlida de l’ecosistema, tipografia del sistema i monograma provisional «C» per favicon/PWA; nom CookAI preservat. No s’ha aprovat un logotip definitiu.

## Publicació i reversió

La producció ha de continuar a la branca `main` fins que el titular revisi la previsualització i aprovi. Publicar la branca de desenvolupament com a Preview, verificar Playwright, mòbil, offline i integracions; després fusionar el PR. Reversió: tornar al desplegament anterior o revertir el commit, sense eliminar localStorage. Vegeu `docs/VALIDACIO.md`.

## Comptes de CookAI a la previsualització

El flux d’autenticació és correu/contrasenya amb Supabase Auth i PKCE.
El registre, la confirmació per correu, la recuperació i el manteniment de la sessió
requereixen un projecte Supabase propi de CookAI. No es fa servir el projecte de Gymvo.
Abans d’activar-lo:

1. Configura a Vercel (entorn Preview) `COOKAI_SUPABASE_URL` i
   `COOKAI_SUPABASE_PUBLISHABLE_KEY` amb una clau `sb_publishable_...`.
   No facis servir una clau secreta o de rol de servei.
2. Al projecte Supabase, habilita el proveïdor Email i Confirm email. Configura
   les URL de redirecció exactes `/?auth=confirm` i `/?auth=recovery` en el domini
   de la previsualització. Configura l’enviament SMTP per poder provar amb usuaris
   externs a l’equip. Quan es publiqui, afegeix les URL exactes del domini definitiu.
3. Comprova el registre i la recuperació des del mateix navegador que ha iniciat
   el flux (PKCE). Si falta configuració, la previsualització continua en mode convidat.

El compte no sincronitza el rebost, la compra, els favorits ni el planificador:
aquestes dades continuen al navegador i es poden exportar des de Preferències.
