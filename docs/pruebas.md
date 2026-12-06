# Informe de pruebas · 6 de diciembre de 2026

## Fuentes, exactitud y vigencia

La carga privada contiene las 30 identidades solicitadas. 28 cuentan con una fuente que identifica el perfil o alias profesional. Dos referencias son históricas y quedan fuera del formulario de seguimiento. Los alias de HamburgFossilsHub conservan el nombre publicado por el propio grupo. Los campos sin evidencia y las fotos sin autorización de reutilización permanecen sin rellenar. La verificación consiste en cotejar las fuentes, sin comprobar buzones mediante envíos ni llamar a teléfonos.

La primera ejecución de vigilancia obtuvo respuesta satisfactoria de 38 de 40 URLs públicas y pudo acceder a al menos una fuente de 29 de las 30 fichas. Mindat y Steinkern devolvieron HTTP 403 a la consulta automatizada. Revisar esas dos fuentes en navegador y la referencia histórica del catálogo de la universidad si continúa fallando. El resultado mide accesibilidad HTTP y no confirma por sí solo el contenido de cada ficha.

## Duplicidades y exportación

`node --test tests/radar.test.mjs` pasó siete pruebas que comprueban IDs, relaciones, URLs, campos obligatorios, ausencia de campos privados en el catálogo, combinación de filtros, horario de Berlín, ponderación con evidencia parcial, seguridad de valores CSV y formato ZIP de Excel. Se probaron las descargas CSV, XLSX y JSON desde el navegador, y se abrió un XLSX de prueba con openpyxl para comprobar sus celdas y el tratamiento de fórmulas como texto.

## Seguridad, privacidad y persistencia

`node scripts/test-rls.mjs` ejecuta la migración y ambos seeds en PGlite, con el esquema Auth de prueba. Verifica los 30 registros, importaciones repetidas, RLS anónima, cuenta no habilitada, escritura propia, bloqueo de lectura y escritura cruzadas y su histórico. El flujo web se probó con respuestas Supabase simuladas. El entorno Supabase alojado requiere una verificación posterior con dos cuentas reales.

Para reproducir el ensayo SQL, descarga PGlite y añade su módulo a `RADAR_PGLITE_MODULE` como URL de archivo. El script usa `reports/deps/pglite/dist/index.js` si la variable falta. Genera los seeds con `node scripts/seed.mjs --private`.

## Visualización móvil y filtros

Edge/Chromium ejecutó `scripts/test-browser.mjs` en 1440 × 1000, 768 × 1024 y 390 × 844. Se verificaron los menús, los dos idiomas, la búsqueda, los diálogos, las exportaciones y el guardado del registro simulado. Las capturas locales de escritorio, tableta, móvil y mapa se generan en `reports/`.

Deja en ejecución `node scripts/serve.mjs`. Para reproducir la prueba, usa la URL de `playwright/index.mjs` en `RADAR_PLAYWRIGHT_MODULE` y la ruta del ejecutable Chromium o Edge en `RADAR_EDGE`.

## Mapa

Leaflet cargó el mapa real de OpenStreetMap con atribución. Se probaron la activación del mapa, el filtro de museos, los marcadores y la apertura de la ficha con coordenadas de la entrada pública de Liether Kalkgrube.

## Despliegue de GitHub Pages

Se comprobó la generación de la carpeta de publicación. La verificación en GitHub debe incluir el workflow, la carga desde la ruta de proyecto y el acceso a la página y sus recursos públicos por HTTPS.

## Integración alojada con Supabase

Se cargaron 30 fichas privadas y 29 registros públicos. Dos cuentas temporales iniciaron sesión con Supabase Auth y guardaron notas distintas sobre el mismo perfil. Cada cuenta recuperó su propia nota tras cerrar sesión y volver a entrar, y la escritura con el identificador de la otra cuenta fue rechazada. Una petición anónima tampoco pudo leer las fichas ni la cola.

La vigilancia de GitHub Actions consultó 38 de 40 fuentes y añadió cuatro propuestas a la cola privada. Las dos cuentas pudieron leer las propuestas y una reinserción desde la cuenta de vigilancia no duplicó el registro. [Ejecución de vigilancia](https://github.com/primitivo-carranza/mineralogie-radar/actions/runs/47675345582)

La prueba alojada detectó que un guardado correcto de PostgREST puede responder con HTTP 201 sin cuerpo. Se corrigió el cliente y se añadió una prueba de regresión. La ejecución que pobló la cola guardó el informe en Git, aunque el paso de Pages falló al localizar el artefacto. El flujo de Pages ahora compila y publica en trabajos separados.
