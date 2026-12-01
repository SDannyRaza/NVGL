/* Shared statistics for fixed-frame ENU position differences, in metres. */
window.SPPStatistics = (() => {
  'use strict';
  const vector = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
  const valid = (row, key = 'enu_m') => row?.ok === true && vector(row[key]);
  const median = sorted => {
    const n = sorted.length;
    if (!n) return null;
    return n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
  };
  // Nearest-rank empirical percentile, documented in both accuracy views.
  const percentile = (sorted, p) => sorted.length ? sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)] : null;
  function summarize(rows, key = 'enu_m') {
    const good = rows.filter(row => valid(row, key)), N = good.length;
    if (!N) return null;
    const axis = [0, 1, 2].map(i => {
      const values = good.map(row => row[key][i]);
      const mean = values.reduce((sum, value) => sum + value, 0) / N;
      return {mean,
        std: Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / N),
        rmse: Math.sqrt(values.reduce((sum, value) => sum + value ** 2, 0) / N),
        max: Math.max(...values.map(Math.abs))};
    });
    return {N, failed: rows.length - N, axis,
      horizontal: Math.hypot(axis[0].rmse, axis[1].rmse),
      horizontalSpread: Math.hypot(axis[0].std, axis[1].std),
      threeD: Math.hypot(...axis.map(a => a.rmse)),
      max3D: Math.max(...good.map(row => Math.hypot(...row[key])))};
  }
  function distribution(rows, centered = false, key = 'enu_m') {
    const st = summarize(rows, key);
    if (!st || st.N < 2) return null;
    const origin = centered ? st.axis.map(a => a.mean) : [0, 0, 0];
    const distances = rows.filter(row => valid(row, key)).map(row =>
      Math.hypot(row[key][0] - origin[0], row[key][1] - origin[1])).sort((a, b) => a - b);
    const drms = centered ? st.horizontalSpread : st.horizontal;
    return {origin, distances, drms, two: 2 * drms,
      twoLabel: centered ? '2DRMS' : '2 × horizontal RMSE',
      cep: median(distances), r95: percentile(distances, .95),
      coverage: 100 * distances.filter(d => d <= 2 * drms + 1e-10).length / distances.length};
  }
  function rejections(rows, key = 'enu_m') {
    const groups = new Map();
    for (const row of rows) {
      if (valid(row, key)) continue;
      const reason = row?.error || (row?.ok ? 'Non-finite or incomplete ENU coordinates' : 'Solution unavailable');
      if (!groups.has(reason)) groups.set(reason, {reason, count: 0, firstEpoch: row?.epoch_index, firstTime: row?.epoch_gps});
      groups.get(reason).count++;
    }
    return [...groups.values()].sort((a, b) => b.count - a.count);
  }
  function matched(series, configurations, key = 'enu_m') {
    const maps = configurations.map(name => new Map((series[name] || []).filter(row => valid(row, key)).map(row => [row.epoch_index, row])));
    const epochs = maps.length ? [...maps[0].keys()].filter(epoch => maps.every(map => map.has(epoch))) : [];
    return {epochs, rows: maps.map(map => epochs.map(epoch => map.get(epoch)))};
  }
  return {valid, median, percentile, summarize, distribution, rejections, matched};
})();
