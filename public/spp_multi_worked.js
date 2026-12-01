/* Worked multi-constellation SPP calculation using values returned by the scientific solver. */
window.SPPMultiWorked = (() => {
  'use strict';

  const SYSTEMS = {G:'GPS', E:'Galileo', C:'BeiDou'};
  const C = 299792458;
  const esc = value => String(value ?? 'Unavailable').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const fmt = (value, digits=3) => Number.isFinite(value) ? Number(value).toLocaleString('en-US',{maximumFractionDigits:digits,minimumFractionDigits:Math.min(digits,Math.abs(value)<10?Math.min(3,digits):0)}) : 'Unavailable';
  const fixed = (value, digits=6) => Number.isFinite(value) ? Number(value).toFixed(digits) : 'Unavailable';
  const tex = source => window.SPPMath?.render ? window.SPPMath.render(source) : `<code class="spp-tex-source">${esc(source)}</code>`;
  const table = (heads, rows) => `<div class="table-scroll mc-worked-table" tabindex="0" role="region" aria-label="Worked solution numerical table"><table><thead><tr>${heads.map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(cell=>`<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const vector = values => `\\begin{bmatrix}${values.map(value => Number.isFinite(value) ? fixed(value,4) : String(value)).join('\\\\')}\\end{bmatrix}`;
  const matrix = rows => `\\begin{bmatrix}${rows.map(row => row.map(value => Number.isFinite(value) ? fixed(value,4) : String(value)).join(' & ')).join('\\\\')}\\end{bmatrix}`;
  const step = (number, title, lead, formula, body='') => `<article class="step mc-worked-step" data-step="mc-${number}"><div class="lesson-heading"><span class="step-number">${String(number).padStart(2,'0')}</span><div><div class="section-label">Multi-constellation SPP · worked calculation</div><h3>${esc(title)}</h3><p>${esc(lead)}</p></div></div>${formula?`<div class="formula-board"><div class="board-label">LaTeX mathematical model</div><div class="equation mc-worked-equation">${tex(formula)}</div></div>`:''}${body}</article>`;

  function normalSystem(H, weights, v) {
    const m = H.length, n = H[0]?.length || 0;
    const N = Array.from({length:n},()=>Array(n).fill(0));
    const u = Array(n).fill(0);
    for (let i=0;i<m;i++) {
      const w = Number(weights[i]);
      for (let a=0;a<n;a++) {
        u[a] += H[i][a] * w * v[i];
        for (let b=0;b<n;b++) N[a][b] += H[i][a] * w * H[i][b];
      }
    }
    return {N,u};
  }

  function render(host, result) {
    if (!host) return;
    if (!result) {
      host.innerHTML = '<div class="mc-empty"><strong>No configuration selected</strong><p>Solve the current epoch, then choose a configuration for a worked calculation.</p></div>';
      return;
    }
    if (!result.ok) {
      host.innerHTML = `<div class="mc-empty"><strong>Worked calculation unavailable</strong><p>${esc(result.error || 'The selected configuration did not converge.')}</p></div>`;
      return;
    }
    const first = result.first_linearization;
    if (!first?.observations?.length || !first.H?.length || !result.iterations?.length) {
      host.innerHTML = '<div class="mc-empty"><strong>Detailed linearization data are unavailable</strong><p>Recalculate the current epoch with detailed output enabled.</p></div>';
      return;
    }

    const systems = [...result.configuration];
    const configName = systems.map(s=>SYSTEMS[s]||s).join(' + ');
    const unknowns = result.unknowns || [];
    const obs0 = first.observations[0];
    const sat0 = result.satellites?.find(s=>s.sat===obs0.sat) || result.satellites?.[0];
    const row0 = first.H[0];
    const v0 = first.misclosures_m[0];
    const w0 = first.weights[0];
    const state0 = result.iterations[0].state;
    const delta0 = result.iterations[0].delta;
    const state1 = state0.map((value,index)=>value+delta0[index]);
    const {N,u} = normalSystem(first.H,first.weights,first.misclosures_m);
    const raw = sat0?.pseudorange_m;
    const corrected = obs0.corrected_m;
    const clock = obs0.clock_m || 0;
    const iono = obs0.iono_m || 0;
    const tropo = obs0.tropo_m || 0;
    const bias = obs0.bias_m || 0;
    const rho0 = obs0.range_m;
    const reference = state0.slice(0,3);
    const finalXYZ = result.ecef_m;
    const dXYZ = finalXYZ.map((value,index)=>value-reference[index]);
    const enu = result.enu_m || [NaN,NaN,NaN];
    const designFormula = `\\mathbf{h}_i=\\begin{bmatrix}\\frac{X-X_s}{\\rho_i}&\\frac{Y-Y_s}{\\rho_i}&\\frac{Z-Z_s}{\\rho_i}&1${systems.slice(1).map(s=>`&\\mathbb{1}_{${s}}`).join('')}\\end{bmatrix}`;
    const convergence = result.iterations.map(it=>[it.iteration,fmt(it.position_update_m,6),it.rank,...it.delta.map(v=>fmt(v,5))]);
    const observationRows = first.observations.map((obs,index)=>[
      obs.sat,
      result.satellites?.find(s=>s.sat===obs.sat)?.code || '—',
      fmt(result.satellites?.find(s=>s.sat===obs.sat)?.pseudorange_m,3),
      fmt(obs.clock_m,4), fmt(obs.iono_m,4), fmt(obs.tropo_m,4), fmt(obs.bias_m,4),
      fmt(obs.corrected_m,3), fmt(obs.range_m,3), fmt(first.misclosures_m[index],3), fmt(first.weights[index],4)
    ]);
    const hRows = first.H.map((row,index)=>[first.observations[index].sat,...row.map(v=>fixed(v,6))]);
    const isbRows = Object.entries(result.isb || {}).map(([system,value])=>[
      `${SYSTEMS[system]||system} − ${SYSTEMS[result.reference_system]||result.reference_system}`,
      fmt(value.metres,5), fmt(value.nanoseconds,4)
    ]);

    host.innerHTML = `<div class="mc-worked-intro"><div><span class="section-label">Computed from the selected RINEX epoch</span><h3>Step-by-Step Multi-Constellation SPP Calculation</h3><p>This worked solution follows the same sequence as the Single Constellation SPP page, but expands the receiver state to include inter-system bias parameters. Every substitution below comes from the current ${esc(configName)} solve.</p></div><div class="mc-worked-summary"><span>Configuration</span><strong>${esc(configName)}</strong><small>${result.count} usable observations · ${result.unknown_count} unknowns · rank ${result.rank}</small></div></div>
    <div class="mc-worked-sequence">
      ${step(1,'Define the receiver state','Use one common ECEF position, one reference-system receiver clock, and one relative clock bias for every additional constellation.',`\\mathbf{x}=\\begin{bmatrix}X&Y&Z&b_{${result.reference_system}}${systems.slice(1).map(s=>`&B_${s}`).join('')}\\end{bmatrix}^{T}`,`<div class="lesson-reading"><h4>Numerical starting state</h4><p>The position starts from the RINEX approximate receiver coordinate. Clock and inter-system-bias states start at zero metres.</p><div class="substitution">${tex(`\\mathbf{x}^{(0)}=${vector(state0)}`)}</div><p><strong>Unknowns:</strong> ${unknowns.map(esc).join(', ')}.</p></div>`)}
      ${step(2,'Correct each measured pseudorange','Apply the enabled satellite-clock, ionosphere, troposphere and broadcast group-delay terms before solving for receiver state.',`P_i^{corr}=P_i^{raw}+c\\,\\delta t_{s,i}-I_i-T_i-B_i`,`<div class="lesson-reading"><h4>Example: ${esc(obs0.sat)}</h4><div class="substitution">${tex(`P_{${obs0.sat}}^{corr}=${fixed(raw,3)}+(${fixed(clock,4)})-(${fixed(iono,4)})-(${fixed(tropo,4)})-(${fixed(bias,4)})=${fixed(corrected,3)}\\;\\text{m}`)}</div><p>The sign convention is exactly the one used by the solver. Disabled terms appear as 0 m; enabled terms come from the selected correction case.</p></div>${table(['Satellite','Code','Raw P [m]','Sat. clock [m]','Iono [m]','Tropo [m]','Bias [m]','Corrected P [m]','Initial range [m]','Misclosure [m]','Weight'],observationRows)}`)}
      ${step(3,'Compute satellite–receiver geometric range','For each satellite, form the Euclidean distance from the current receiver estimate to the satellite ECEF coordinate.',`\\rho_i^{(0)}=\\sqrt{(X^{(0)}-X_{s,i})^2+(Y^{(0)}-Y_{s,i})^2+(Z^{(0)}-Z_{s,i})^2}`,`<div class="lesson-reading"><h4>Example: ${esc(obs0.sat)}</h4><div class="substitution">${tex(`\\rho_{${obs0.sat}}^{(0)}=${fixed(rho0,3)}\\;\\text{m}`)}</div><p>The satellite ECEF coordinates are broadcast-ephemeris coordinates evaluated for the signal transmission time and expressed in the reception frame used by the solver.</p></div>`)}
      ${step(4,'Form the pseudorange misclosure','Subtract modeled geometric range and the constellation-specific receiver-clock state from the corrected observation.',`v_i=P_i^{corr}-\\rho_i-b_{s(i)}`,`<div class="lesson-reading"><h4>First linearization</h4><div class="substitution">${tex(`v_{${obs0.sat}}=${fixed(corrected,3)}-${fixed(rho0,3)}-0=${fixed(v0,3)}\\;\\text{m}`)}</div><p>At the initial iterate all receiver clock and ISB states are zero, so the first misclosure is the corrected pseudorange minus geometric range.</p></div>`)}
      ${step(5,'Build one design-matrix row per observation','The first three columns are the line-of-sight derivatives. The clock columns identify which constellation generated the observation.',designFormula,`<div class="lesson-reading"><h4>Example row: ${esc(obs0.sat)}</h4><div class="substitution">${tex(`\\mathbf{h}_{${obs0.sat}}=${matrix([row0])}`)}</div><p>The actual number of clock columns follows the selected configuration; the reference constellation uses the common clock column and each additional constellation activates its own ISB column.</p></div>${table(['Satellite',...unknowns],hRows)}`)}
      ${step(6,'Apply the selected observation weights','Equal weighting uses one for every observation. Elevation weighting uses the squared sine of elevation.',result.weighting==='elevation'?`w_i=\\sin^2(El_i)`:`w_i=1`,`<div class="lesson-reading"><h4>${esc(result.weighting==='elevation'?'Elevation-dependent':'Equal')} weighting</h4><div class="substitution">${tex(result.weighting==='elevation'?`w_{${obs0.sat}}=\\sin^2(${fixed(obs0.el_deg,2)}^{\\circ})=${fixed(w0,6)}`:`w_{${obs0.sat}}=${fixed(w0,1)}`)}</div><p>The diagonal weight matrix is ${tex('\\mathbf{W}=\\operatorname{diag}(w_1,\\ldots,w_m)')}.</p></div>`)}
      ${step(7,'Solve the weighted least-squares update','Use the normal equations to estimate the correction to position, receiver clock and inter-system biases.',`\\Delta\\mathbf{x}=(\\mathbf{H}^{T}\\mathbf{W}\\mathbf{H})^{-1}\\mathbf{H}^{T}\\mathbf{W}\\mathbf{v}`,`<div class="lesson-reading"><h4>Normal-equation system for iteration 1</h4><div class="substitution">${tex(`\\underbrace{${matrix(N)}}_{\\mathbf{H}^{T}\\mathbf{W}\\mathbf{H}}\\;\\Delta\\mathbf{x}=\\underbrace{${vector(u)}}_{\\mathbf{H}^{T}\\mathbf{W}\\mathbf{v}}`)}</div><h4>Computed first correction</h4><div class="substitution">${tex(`\\Delta\\mathbf{x}^{(0)}=${vector(delta0)}`)}</div></div>`)}
      ${step(8,'Update the receiver state','Add the least-squares correction to the current estimate and recompute satellite geometry and misclosures.',`\\mathbf{x}^{(k+1)}=\\mathbf{x}^{(k)}+\\Delta\\mathbf{x}^{(k)}`,`<div class="lesson-reading"><h4>First update</h4><div class="substitution">${tex(`\\mathbf{x}^{(1)}=${vector(state0)}+${vector(delta0)}=${vector(state1)}`)}</div><p>The solver repeats the nonlinear range calculation until the largest state correction is below the convergence threshold.</p></div>${table(['Iteration','Position update [m]','Rank',...unknowns.map(name=>'Δ '+name+' [m]')],convergence)}`)}
      ${step(9,'Read the converged ECEF and geodetic position','The final state contains the receiver ECEF coordinates and clock parameters. ECEF is then transformed to geodetic latitude, longitude and ellipsoidal height.',`\\hat{\\mathbf{r}}_{ECEF}=\\begin{bmatrix}\\hat X&\\hat Y&\\hat Z\\end{bmatrix}^{T}`,`<div class="lesson-reading"><div class="definition-strip"><article><span>ECEF X</span><strong>${fmt(finalXYZ[0],4)} m</strong><p>Earth-fixed X coordinate.</p></article><article><span>ECEF Y</span><strong>${fmt(finalXYZ[1],4)} m</strong><p>Earth-fixed Y coordinate.</p></article><article><span>ECEF Z</span><strong>${fmt(finalXYZ[2],4)} m</strong><p>Earth-fixed Z coordinate.</p></article></div><div class="substitution">${tex(`\\varphi=${fixed(result.geodetic.lat_deg,8)}^{\\circ},\\quad\\lambda=${fixed(result.geodetic.lon_deg,8)}^{\\circ},\\quad h=${fixed(result.geodetic.height_m,3)}\\;\\text{m}`)}</div></div>`)}
      ${step(10,'Transform the position difference to ENU','Rotate the final ECEF difference relative to the RINEX approximate receiver coordinate into local East, North and Up components.',`\\begin{bmatrix}E\\\\N\\\\U\\end{bmatrix}=\\mathbf{R}_{ENU}\\left(\\hat{\\mathbf r}_{ECEF}-\\mathbf r_{ref}\\right)`,`<div class="lesson-reading"><div class="substitution">${tex(`\\Delta\\mathbf r_{ECEF}=${vector(dXYZ)}\\;\\text{m}`)}</div><div class="substitution">${tex(`\\begin{bmatrix}E\\\\N\\\\U\\end{bmatrix}=${vector(enu)}\\;\\text{m}`)}</div><p>These ENU values are relative to the approximate RINEX header coordinate. They are not surveyed absolute accuracy unless that reference coordinate is independently known to survey quality.</p></div>`)}
      ${step(11,'Interpret inter-system biases','Each additional constellation receives a relative clock/code-delay state with respect to the reference constellation.',`B_s=b_s-b_{${result.reference_system}},\\qquad\\Delta t_s=\\frac{B_s}{c}`,isbRows.length?`<div class="lesson-reading">${table(['Effective bias','Metres','Nanoseconds'],isbRows)}<p>These are effective receiver inter-system biases. They include receiver code-delay differences and any remaining constellation time-system offset represented by the observation model.</p></div>`:`<div class="lesson-reading"><p>This is a single-constellation solution, so no inter-system bias is required.</p></div>`)}
      ${step(12,'Assess geometry and residual fit','Use the converged design matrix for geometric DOP and the post-fit pseudorange residuals for model fit.',`PDOP=\\sqrt{q_{XX}+q_{YY}+q_{ZZ}},\\qquad RMS_v=\\sqrt{\\frac{1}{m}\\sum_{i=1}^{m}v_i^2}`,`<div class="lesson-reading"><div class="definition-strip"><article><span>PDOP</span><strong>${fmt(result.dop?.PDOP,3)}</strong><p>3D geometry amplification.</p></article><article><span>HDOP</span><strong>${fmt(result.dop?.HDOP,3)}</strong><p>Horizontal geometry amplification.</p></article><article><span>VDOP</span><strong>${fmt(result.dop?.VDOP,3)}</strong><p>Vertical geometry amplification.</p></article></div><div class="substitution">${tex(`RMS_v=${fixed(result.residual_rms_m,4)}\\;\\text{m}`)}</div><p>DOP is dimensionless and residual RMS measures internal fit. Neither quantity by itself proves absolute positioning accuracy.</p></div>`)}
    </div>`;
  }

  return {render};
})();
