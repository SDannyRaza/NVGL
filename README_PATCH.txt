NVGL Multi-Constellation SPP correction lock patch
Date: 2026-12-01

Behavior:
- Multi-constellation SPP always uses correction preset 4 (all six implemented corrections ON).
- Active models: satellite clock, ionosphere, troposphere, relativistic clock, broadcast group delay, Earth rotation.
- Multi-constellation frontend switches display ON and are locked while Multi-Constellation mode is active.
- Previous single-constellation switch state is restored visually when returning to Single-Constellation mode.
- Python multi-experiment and multi-series endpoints force the full correction case even if a stale client requests another case.

After copying this patch into an existing NVGL repository, run:
  npm run build
  npm run verify
  npm test
