NVGL SPP Fair Comparison + Live Map + Sticky Correction Controls Patch
=====================================================================

Copy the CONTENTS of this patch folder into the root of your existing NVGL repository and choose Replace/Merge when prompted.

What this patch changes
-----------------------
1. Multi-constellation correction switches remain adjustable. They are NOT locked.
2. Default SPP startup remains the fully corrected implemented model (Case 4), but any correction can be switched on/off for experiments.
3. Single vs Multi-Constellation fair comparison runs GPS, Galileo, BeiDou, GPS+Galileo, GPS+BeiDou, Galileo+BeiDou, and GPS+Galileo+BeiDou using:
   - the same epoch range,
   - the same elevation mask,
   - the same correction switch state,
   - the same weighting model,
   - and only the intersection of epochs where all seven configurations converge.
4. Summary graph/table provides matched-epoch CEP50, 2DRMS, R95, mean PDOP, mean usable observations, and mean redundancy.
5. Live map rejects invalid/non-finite coordinates and radii instead of allowing one bad epoch to break Leaflet.
6. Live map uses OpenStreetMap first, automatically tries Esri if OSM tiles fail, and keeps GNSS overlays visible if both basemaps are unavailable.
7. Correction controls are sticky/compact so they remain accessible while scrolling.
8. SPP bootstrap was regenerated after solver/API changes.

Validation
----------
- 85/85 automated tests passed.
- npm run verify passed all 7 dashboard routes and JavaScript syntax checks.
- npm run build completed successfully.
- 100-epoch, Case-4, 10-degree, equal-weight check: all 100 epochs were shared successfully across all 7 configurations.

After copying, from the NVGL root run:
  git status
  git add .
  git commit -m "Improve fair single vs multi SPP comparison and live map"
  git push origin main

Vercel will run npm run build automatically according to vercel.json.
