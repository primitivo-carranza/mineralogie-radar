# Arquitectura y puesta en marcha

## Componentes

- GitHub Pages recibe exclusivamente `dist/`, generado por `scripts/build.mjs` a partir de una lista de archivos públicos. Las rutas por fragmento funcionan bajo `/mineralogie-radar/`.
- El catálogo público se edita en `site/data/catalog.json` y se conserva en Git. `node scripts/seed.mjs` genera la réplica SQL, con entidades y vínculos. La aplicación pública lee JSON y puede funcionar con Supabase desconectado.
- Supabase Auth y PostgREST sirven las fichas y los seguimientos. Las fichas iniciales y la cola de candidatos son visibles solo para miembros autorizados. Cada seguimiento y su histórico solo son visibles para el propietario. Los cambios de contacto generan un evento de auditoría con ID, fecha y operación. Las descripciones privadas permanecen en la fila operativa.
- Las relaciones enlazan fichas privadas con instituciones, excursiones, lugares, publicaciones y eventos del catálogo. Los identificadores son estables. El importador omite actualizaciones idénticas. Las altas y revisiones editoriales de las fichas se hacen por importación SQL.
- La portada incorpora una lámina de Ernst Haeckel, dominio público. El mapa carga Leaflet 1.9.4 con SRI y pide teselas a OpenStreetMap tras la acción del usuario. Mantén visibles los créditos y conserva los enlaces de procedencia de las coordenadas. [Ilustración](https://commons.wikimedia.org/wiki/File:Haeckel_Amaltheus_margaritatus.jpg) · [Política de teselas](https://operations.osmfoundation.org/policies/tiles/)

## GitHub Pages

Repositorio previsto `primitivo-carranza/mineralogie-radar`, rama `main`. Entra con la cuenta `primitivo-carranza` y crea el repositorio público vacío, sin README inicial. Desde este espacio de trabajo, con credenciales Git de esa cuenta, puedes subir el código local:

```powershell
git remote add origin https://github.com/primitivo-carranza/mineralogie-radar.git
git push -u origin main
```

Elige **Settings → Pages → Build and deployment → Source → GitHub Actions**. Ejecuta **Publicar GitHub Pages** desde Actions y comprueba la URL del entorno `github-pages`. Si el repositorio ya tiene contenido, incorpora los archivos mediante una rama y conserva su historial. [Configuración oficial de Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

El despliegue funciona con el catálogo público desde el primer arranque. Para activar las fichas y seguimientos, crea en **Settings → Secrets and variables → Actions → Variables**:

- `RADAR_SUPABASE_URL`: `https://<referencia>.supabase.co`.
- `RADAR_SUPABASE_PUBLISHABLE_KEY`: clave pública de Supabase con prefijo `sb_publishable_`.

Vuelve a ejecutar el workflow tras cambiar esas variables. La compilación aborta si la configuración es incompleta o si detecta un formato de clave diferente al previsto.

## Supabase

1. Crea un proyecto dedicado. En **SQL Editor**, ejecuta primero `supabase/migrations/20261206080000_radar.sql`. Aplica también `supabase/seed.sql` y, desde el espacio local, `private/seed.sql`. Ese último archivo contiene perfiles profesionales protegidos. Mantén `private/` fuera de Git y de cualquier envío público.
2. En **Authentication**, deshabilita el alta pública y crea la primera cuenta con un correo confirmado. En el editor SQL, registra su UUID con `insert into public.radar_members(user_id) values ('<UUID>');`.
3. Aplica la configuración pública en GitHub. Comprueba la pantalla anónima, inicia sesión con la cuenta autorizada y verifica el guardado y la lectura de un registro ficticio con una segunda cuenta. Configura los canales de contacto del operador del sitio antes de usar fichas para seguimiento real.
4. Si necesitas actualizar fichas o relaciones, edita `private/candidates.json`, ejecuta `node scripts/seed.mjs --private` y aplica los SQL generados. Los datos del catálogo se actualizan editando el JSON, regenerando `supabase/seed.sql` y publicando el cambio. Las eliminaciones requieren una operación explícita.

La clave publicable identifica el proyecto. Auth y RLS limitan las filas accesibles. El navegador mantiene la sesión en memoria. [Guía de RLS de Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security)

## Vigilancia semanal

`watch.yml` usa el lunes a las 08:00 en `Europe/Berlin`, con ajuste horario gestionado por GitHub. Requiere que esté en la rama predeterminada. Se puede ejecutar manualmente desde Actions, y GitHub puede demorar el inicio de ejecuciones programadas. [Sintaxis oficial de horarios](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#onschedule)

El flujo obtiene páginas de fuentes y metadatos de Crossref, comprueba respuestas HTTP, detecta cambios y enlaces de interés, y registra el resumen y el histórico. Guarda URLs candidatas sólo en una cola autenticada si el watcher está configurado. El artefacto `revision-publica` contiene propuestas de eventos, lugares y publicaciones. Se revisa la identidad, fecha, acceso y derechos antes de incorporar una propuesta al catálogo. La comprobación de accesibilidad de una fuente no renueva su fecha de verificación editorial. El radar no envía mensajes.

Para habilitar la lectura de fichas y escritura de la cola, crea una cuenta Auth de servicio con la contraseña reservada a Actions, añádela a `radar_members` y a `radar_watchers`:

```sql
insert into public.radar_members(user_id) values ('<UUID-del-watcher>');
insert into public.radar_watchers(user_id) values ('<UUID-del-watcher>');
```

Configura los secretos `RADAR_WATCH_URL`, `RADAR_WATCH_PUBLISHABLE_KEY`, `RADAR_WATCH_EMAIL` y `RADAR_WATCH_PASSWORD`. Esta cuenta usa los permisos de un usuario Auth. Sus credenciales no pertenecen a los archivos ni al artefacto Pages. El workflow necesita poder escribir su commit de informe en `main`. Tras guardar un informe, vuelve a publicar Pages con la revisión guardada.

Sin esos secretos, el workflow conserva la vigilancia del catálogo público. Para un ensayo local, `node scripts/watch.mjs` escribe en `reports/` y `private/review-candidates.json`. En el módulo **Fuentes de vigilancia**, el enlace de configuración lleva al registro versionado. Usa `enabled: false` para pausar una fuente.
