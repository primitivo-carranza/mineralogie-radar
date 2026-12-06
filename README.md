# Hamburger Mineralien- und Fossilienfreunde

Radar personal de mineralogía y paleontología para Hamburgo y el norte de Alemania · RAD-MF-HH-001.

Sitio estático en castellano, inglés y alemán para GitHub Pages. Directorio privado y seguimiento persistente mediante Supabase. Cartografía Leaflet con teselas de OpenStreetMap.

- [Manual de usuario](docs/manual.md)
- [Arquitectura y puesta en marcha](docs/tecnica.md)
- [Auditoría y pruebas](docs/pruebas.md)

## Vista previa

Se necesita Node.js 24. No hay paso de instalación para el sitio.

```powershell
node scripts/serve.mjs
node --test tests/radar.test.mjs
node scripts/build.mjs
```

La vista previa se abre en [127.0.0.1:4173](http://127.0.0.1:4173/). El código del sitio está en `site/`, la salida de Pages se genera en `dist/` y el esquema y los datos públicos están en `supabase/`. La carpeta local `private/` se excluye de Git y de la compilación.

El proyecto es independiente de PCT Engineering Resources.
