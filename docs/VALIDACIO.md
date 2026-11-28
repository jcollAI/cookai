# Revisió CookAI — 28/11/2026

## Abast
Nom CookAI conservat. Només s’ha editat CookAI. Sense canvis a Shopify, Liftid/Gymvo, DNS, Supabase o producció.

## Verificat
- 13 proves superades: càlcul de racions, coincidències CA/ES/EN, calendaris, nutrició parcial i compra idempotent.
- Proves DOM de cerca → favorita → fitxa → racions → nutrició manual → planificació → compra; migració v2/v3 i error de connexió.
- Cerca real al servidor contra TheMealDB amb `chicken`: 25 receptes, sense clau Brave.
- Consulta Storefront de Shopify validada contra l’esquema 2026-07. La botiga en directe retorna «Online Store channel is locked».
- El repositori actual és jcollAI/cookai; base 2bf2ac523eb68ee8be5693ef9b9468f271e506a1.

## Bloquejos de verificació
- El navegador al núvol no arriba al localhost del servidor remot. Playwright està disponible però no hi ha binari de Chromium funcional i la descàrrega oficial ha retornat HTTP 403. Les proves DOM no substitueixen una verificació visual, d’accessibilitat o de PWA amb navegador real. Repetir-les sobre la Preview.
- La connexió Vercel no llista el projecte de l’equip conegut. La integració GitHub-Vercel estava activa al commit base; revisar l’estat del PR per saber si s’ha generat Preview.
- Brave no té clau: pendent la cerca àmplia i validació dels formats enriquits retornats en directe. No hi ha garantia de trobar qualsevol plat.
- Catàleg Cuina no publicat/disponible. No s’han inventat productes.

## Abans de producció
1. Obrir la Preview en navegador real a 390 i 1440 px; comprovar consola, overflow i accessibilitat.
2. Verificar install/offline, persistència i exportació/importació amb una còpia pròpia.
3. Configurar Brave amb el mecanisme segur i el pla/pressupost aprovat; provar galtes de porc i filtres.
4. Fer disponible el catàleg de cuina de Lumelvi des del seu projecte i tornar a provar preu, disponibilitat i enllaç.
5. Revisar permisos d’ús de les fonts i aprovació visual. No aprovar encara la distribució en app stores.
6. Obtenir aprovació del titular abans de producció o nous dominis.

## Costos
No s’ha contractat ni activat cap servei de pagament. S’utilitza l’allotjament i la integració existents. Imports d’API/hosting futurs no verificats; depenen del pla real i la quota que s’aprovi. Nutrició manual sense API de pagament.
