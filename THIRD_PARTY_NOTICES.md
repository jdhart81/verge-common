# Third-party notices

Project code uses AGPL-3.0-only. Bundled third-party code retains its license.

## shadcn/ui and generated UI primitives

```text
MIT License

Copyright (c) 2023 shadcn

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

```

## Direct dependency licenses

- @base-ui/react: MIT
- @cloudflare/vite-plugin: MIT
- @cloudflare/workers-types: MIT OR Apache-2.0
- @openai/sites-vite-plugin: MIT
- @shadcn/react: MIT
- @tailwindcss/postcss: MIT
- @turf/* (area, boolean-intersects, buffer, difference, intersect, union and other Turf.js 7 modules, used directly and by @viridis/dfm-core): MIT
- @types/node: MIT
- @types/react: MIT
- @types/react-dom: MIT
- @viridis/dfm-core 0.3.0 (vendored as `vendor/viridis-dfm-core-0.3.0.tgz`, the `npm pack` of `packages/dfm-core` in jdhart81/hdfm-framework, Copyright (c) 2025 Justin Hart): MIT. `tests/dfm-watershed-fixture.mjs` is copied from the same repository under the same license.
- @vitejs/plugin-react: MIT
- @vitejs/plugin-rsc: MIT
- class-variance-authority: Apache-2.0
- clsx: MIT
- cmdk: MIT
- date-fns: MIT
- drizzle-kit: MIT
- drizzle-orm: Apache-2.0
- embla-carousel-react: MIT
- input-otp: MIT
- lucide-react: ISC
- maplibre-gl: BSD-3-Clause
- oxfmt: MIT
- oxlint: MIT
- oxlint-tsgolint: MIT
- react: MIT
- react-day-picker: MIT
- react-dom: MIT
- react-resizable-panels: MIT
- react-server-dom-webpack: MIT
- recharts: MIT
- shadcn: MIT
- tailwind-merge: MIT
- tailwindcss: MIT
- tw-animate-css: MIT
- typescript: Apache-2.0
- vinext: MIT
- vite: MIT
- wrangler: MIT OR Apache-2.0

Full license texts for installed dependencies are included in their respective packages.

## Optional boundary basemap

The boundary editor uses MapLibre GL JS 6.7.0 with [OpenFreeMap's Liberty style](https://openfreemap.org/quick_start/). OpenFreeMap/OpenMapTiles and OpenStreetMap data attribution is displayed by the map's attribution control and must remain visible. OpenStreetMap data is distributed under the ODbL; see [OpenStreetMap copyright](https://www.openstreetmap.org/copyright). The hosted map service is external to this repository. Users opt in before it loads.

## The land map in the phone apps

Both apps use [MapLibre Native](https://github.com/maplibre/maplibre-native) (BSD-2-Clause): 7.1.0 on iPhone and 13.8.1 (OpenGL) on Android, with the same street map as the website. On Android it brings MapLibre Java and Gestures (BSD-2-Clause), OkHttp, Okio, Gson and Timber (Apache-2.0). The attribution button on the map must remain visible.

## Optional imagery worker

The optional Python worker uses NumPy, Rasterio and dependencies pinned in `workers/imagery/requirements.txt`. They are installed separately and retain their upstream licenses and notices in their installed distributions. Rasterio includes native geospatial dependencies whose applicable notices must also be preserved when distributing a packaged runtime. This repository does not vendor those packages or their binary wheels.

## Worldwide map data

Landscapes outside the United States (`docs/WORLD_MAP.md`) are drawn from these. The data is not in this repository; the drawings are derived from it.

- HydroSHEDS version 2, flow directions and river network: CC BY 4.0. Lehner, B., Roth, A., Huber, M., Anand, M., Thieme, M. (2022), A sharper look at the world's rivers and catchments, Eos 103, https://doi.org/10.1029/2022EO220167. https://www.hydrosheds.org
- HydroLAKES version 1.0: CC BY 4.0. Messager, M. L., Lehner, B., Grill, G., Nedeva, I., Schmitt, O. (2016), Nature Communications 7, 13603. https://www.hydrosheds.org
- RESOLVE Ecoregions 2017: CC BY 4.0. Dinerstein, E. and others (2017), BioScience 67(6), 534-545. https://ecoregions.appspot.com
- GeoNames: CC BY 4.0. https://www.geonames.org
