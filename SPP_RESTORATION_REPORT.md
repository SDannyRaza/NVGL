# SPP map restoration and navigation consistency

## Changes
- Separate Single Constellation SPP and Multi-Constellation SPP mode buttons; both expose the same six main views (Observations, Positioning mathematics, Correction models, Live position map, Accuracy and statistics, Laboratory exercise).
- Removed redundant chapter/topic/step dropdown navigation and nested experiment tabs; configuration and metric choices are direct buttons. The original theoretical content JSON is retained in the source. The 12 numerical steps and their LaTeX symbol definitions remain in the mathematical view; relevant clock and ISB theory is also included in the correction view.
- The existing GPS Leaflet map can be opened both from Live position map and Accuracy and statistics. Both GPS and multi-constellation have geographic receiver overlays and equal-scale horizontal error plots. Multi-GNSS uses real solver-returned geodetic coordinates; displays current configuration markers and selected-configuration epoch positions. The multi-GNSS map uses the same bundled Leaflet assets, without a new dependency.
- CEP50 is the empirical nearest-rank 50th percentile of radial distances, R95 the 95th percentile, and 2DRMS twice the radial RMS distance. At least two successful series epochs are required for the displayed accuracy circles. Both reference-centred and mean-centred views are available. The approximate RINEX header is not independently surveyed truth.
- Six correction switches plus Enable all/Disable all remain visible above every SPP view. They are shared by both modes; the existing metre-valued custom correction case IDs are passed to the multi-GNSS solver. Changes invalidate stale results, and the active multi-GNSS workspace re-solves automatically. Equal/elevation weighting remains a multi-GNSS choice.
- Retained all seven constellation configurations, A/B/C clock-model comparison, numerical steps, observation matrices, skyplot, DOP and residual comparisons, series analysis and JSON export. No Python solver or other lab module changed.

## Verification
- Existing automated tests: 85 passed (0 failed).
- Static production build and all 7 dashboard routes pass; all 49 custom browser scripts pass syntax validation.
- Chromium component-level test with full SPP markup, local CSS/JS and native Python RINEX-derived response fixtures: GPS map and accuracy view, multi-GNSS map and accuracy view, CEP50 after three epochs, reference/mean view controls, shared switches, 12 worked steps and term definitions, six navigation views, and desktop/mobile visibility passed with no JS page errors.
- Full hosted navigation was blocked by the browser sandbox. Basemap network tiles and the production Pyodide/Vercel deployment were not tested. The browser component check uses native solver fixtures rather than claiming an end-to-end live WebAssembly test. Internet is required for street tiles, but marker/accuracy overlays use computed local data.

## Deployment
Extract the NVGL folder into the existing repository, replacing files without touching `.git`. Run `npm test`, `npm run build`, `npm run verify`, then commit and push to the configured deployment branch. The ZIP excludes `.git`, generated `dist`, and local caches, matching the previous refined source archive.
