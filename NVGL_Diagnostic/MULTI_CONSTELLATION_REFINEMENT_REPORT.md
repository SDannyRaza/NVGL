# Multi-Constellation SPP refinement

## Changes
- Removed the repeated interactive model-structure/bias-slider panel from every lecture topic. The dedicated ISB numerical example remains in Chapter 3.
- Added equation-specific LaTeX symbol definitions and units to all 38 topics and all 12 steps of the numerical calculation. Existing local KaTeX/MathML renderer is retained; no additional CDN or library was added.
- Reworked Chapter 6 navigation, lab setup, result tabs, comparison metric cards, contextual experiment links, next-action buttons, responsive typography and keyboard focus indicators. The full experimental dataset, configuration comparisons, skyplots, series, ISBs, raw tables, export and failure messages are retained.
- Added worked-step navigation and actual first-iteration ECEF range substitution; clarified the weight floor and convergence threshold to match the unchanged Python solver. Approximate-reference ENU is still distinguished from surveyed accuracy.
- Kept all other modules unchanged from the supplied optimized archive. The deliverable contains the source project, not the generated dist directory or Git metadata. Vercel regenerates dist using npm run build.

## Verification
- `npm test`: 85 passed, 0 failed (including rendering checks for every lecture equation and symbol definition).
- `npm run build`: passed, versioned source assets and cache checksums.
- `npm run verify`: all seven dashboard routes, scientific asset manifest and 49 custom browser scripts passed.
- Native Python solver: all seven configurations converged at bundled epoch 0 with default settings.
- Chromium component smoke test: navigated all 38 topics; verified removed panel, 3 result tabs, 4 comparison metrics, all 12 worked-step glossaries and rendered equations for G, EC and GEC. Native solver output was injected into the component; no JavaScript errors. Inspected desktop worked-calculation and mobile setup screenshots. Plotting and API transport were stubbed for the component smoke test; the full live WASM/Plotly end-to-end flow and live Vercel deployment were not exercised.
