/* Multi-constellation teaching and experiments. All reported data come from the Python solver. */
window.SPPMulti = (() => {
  'use strict';
  const get=id=>document.getElementById(id);
  const systems={G:'GPS',E:'Galileo',C:'BeiDou'};
  const configs=['G','E','C','GE','GC','EC','GEC'];
  const configColors={G:'#55a8ff',E:'#48d6c7',C:'#ffc45b',GE:'#dc8bff',GC:'#ff8c85',EC:'#9b9fff',GEC:'#8bdbac'};
  const categories=configs.map(s=>[...s].join('+'));
  const valid = row => SPPStatistics.valid(row);
  const label=s=>[...s].map(c=>systems[c]).join(' + ');
  const safe=value=>String(value??'Unavailable').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const formatters=new Map();
  const number=(v,d=3)=>{if(!Number.isFinite(v))return 'Unavailable';if(!formatters.has(d))formatters.set(d,new Intl.NumberFormat('en-US',{maximumFractionDigits:d}));return formatters.get(d).format(v)};
  const charts=SPPMultiRuntime.createChartQueue();
  const queueChart=(id,draw)=>charts.set(id,draw);
  let content,payload=null,seriesData={},generation=0,busy=false,activeKey='';
  let pane='compare';
  let seriesConfigurations=[];
  const context=()=>({epoch:Number(get('epoch').value),mask:Number(get('mask').value),case:Number(get('case').value),weighting:get('mc-weight').value});
  const key=()=>JSON.stringify(context());
  const table=(heads,rows)=>`<div class="table-scroll" tabindex="0" role="region" aria-label="Numerical results; scroll horizontally for additional columns"><table><thead><tr>${heads.map(h=>`<th>${safe(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(x=>`<td>${safe(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  function mount(host){
    host.innerHTML=`<section id="mc-lab" class="mc-lab"><div class="section-label">Real RINEX experiment / controlled comparisons</div><h3 id="mc-view-title">Observations and current SPP solution</h3><p class="mc-lab-description">Use the measured RINEX data to compare positioning configurations, follow a complete numerical solution, or analyse changes over time.</p><p id="mc-context"></p><p class="mc-note">The shared epoch, elevation mask and six correction switches above apply to both single- and multi-constellation SPP. For a fair comparison, every configuration in the summary uses the same selected correction settings, weighting model and matched successful epochs.</p><div class="mc-lab-controls"><label>Relative observation weights<select id="mc-weight"><option value="equal">Equal weights</option><option value="elevation">Elevation: sin²(El)</option></select></label><button id="mc-run" type="button">Solve seven configurations</button><button id="mc-export" type="button" disabled>Export experiment JSON</button></div><p id="mc-status" role="status" aria-live="polite">Choose an epoch and solve to obtain measured results.</p><div id="mc-results" hidden><div id="mc-config-table"></div><h3>Principal Comparison: Models A, B and C</h3><p>Matched GEC observations and correction settings isolate the common-clock constraint from the ISB model. Reference-relative ENU is not surveyed accuracy.</p><div id="mc-abc"></div><p id="mc-finding" class="mc-note"></p><div class="mc-selection"><label for="mc-config">Inspect a configuration<select id="mc-config">${configs.map(s=>`<option value="${s}" ${s==='GEC'?'selected':''}>${label(s)}</option>`).join('')}</select></label></div><div id="mc-state"></div><div class="mc-charts"><article><h4>Usable Satellite Directions</h4><div id="mc-sky" class="plot"></div></article><article><h4>Position DOP Across Configurations</h4><div id="mc-dop" class="plot"></div></article></div><details><summary>Actual observations and design matrix</summary><div id="mc-observations"></div><div id="mc-exclusions"></div><div id="mc-matrix"></div></details><details><summary>Iterative weighted least-squares updates</summary><div id="mc-iterations"></div></details></div>
      <section class="mc-series"><h3>Epoch-Series Analysis</h3><p>Calculate consecutive epochs for one configuration or all seven. Failed epochs remain gaps. Stop pauses after the current batch of at most 25 epochs.</p><div class="mc-lab-controls"><label>Configurations<select id="mc-series-config">${configs.map(s=>`<option value="${s}" ${s==='GEC'?'selected':''}>${label(s)}</option>`).join('')}<option value="all">All seven configurations</option></select></label><label>Epochs from current selection<input id="mc-epochs" type="number" min="2" max="${meta.epoch_count}" value="100" step="1"></label><button id="mc-series-run" type="button">Calculate series</button><button id="mc-stop" type="button" hidden>Stop calculation</button></div><p id="mc-series-status" role="status"></p><div id="mc-series-results" hidden><div id="mc-statistics"></div><label class="mc-metric-label">Graph topic<select id="mc-series-metric"><option value="dop">Position DOP</option><option value="redundancy">Observations and redundancy</option><option value="enu">ENU repeatability</option><option value="isb">Inter-system biases</option></select></label><div id="mc-series-plot" class="plot"></div><div id="mc-scatter" class="plot" hidden></div></div></section></section>`;
    enhanceLayout(host);
    get('mc-run').onclick=run;get('mc-config').onchange=()=>{renderSelected();renderCorrections();renderAccuracy()};
    get('mc-series-run').onclick=runSeries;get('mc-stop').onclick=()=>{generation++;setBusy(false);if(Object.values(seriesData).some(rows=>rows.length)){get('mc-series-results').hidden=false;renderSeries()}get('mc-series-status').textContent+=' Stopped; completed batches are retained.';if(get('mc-status').textContent.startsWith('Solving'))get('mc-status').textContent='Stopped; the pending result will be discarded.'};
    get('mc-series-metric').onchange=renderSeries;
    get('mc-series-field').onchange=renderSeries;
    get('mc-comparison-metric').onchange=renderGeometryComparison;
    get('mc-repeatability-metric').onchange=renderRepeatability;
    get('mc-fair-metric').onchange=renderFairComparison;
    get('mc-weight').onchange=contextChanged;
    get('mc-export').onclick=exportData;
  }
  function enhanceLayout(host){
    const lab=get('mc-lab');
    const panels={};for(const id of ['compare','inspect','series']){const panel=document.createElement('div');panel.id='mc-pane-'+id;panel.className='mc-result-pane';panels[id]=panel;lab.append(panel)}
    const controls=get('mc-weight').closest('.mc-lab-controls');controls.classList.add('mc-experiment-controls');
    const actions=document.createElement('div');actions.className='mc-primary-actions';actions.append(get('mc-run'),get('mc-export'),get('mc-stop'));controls.append(actions);get('mc-run').textContent='Solve current epoch';
    const setup=document.createElement('section');setup.className='mc-setup';setup.innerHTML='<div class="mc-block-heading"><span class="mc-stage-number">01</span><div><h4>Configure the experiment</h4><p>Set the observation epoch and elevation mask in the shared controls above, then select correction and weighting models here.</p></div></div>';
    get('mc-context').before(setup);setup.append(get('mc-context'),controls,get('mc-status'));
    const interpretation=document.createElement('p');interpretation.id='mc-model-interpretation';interpretation.className='mc-note';get('mc-context').after(interpretation);
    const tabDescriptions={compare:'Compare availability, geometry and clock models for the seven configurations.',inspect:'Select a configuration and trace the actual calculations, from observations to position and clock estimates.',series:'Evaluate repeatability, geometry, redundancy and biases over consecutive epochs.'};
    for(const [id,description] of Object.entries(tabDescriptions)){const hint=document.createElement('p');hint.className='mc-pane-description';hint.textContent=description;panels[id].prepend(hint)}
    const scope=lab.querySelector(':scope > .mc-note'),help=document.createElement('details');help.className='mc-settings-help';help.innerHTML='<summary>Shared settings and model scope</summary>';scope.before(help);help.append(scope);
    panels.compare.append(get('mc-results'));
    const empty=document.createElement('div');empty.id='mc-compare-empty';empty.className='mc-empty';empty.innerHTML='<strong>Compare seven positioning configurations</strong><p>Solve the current epoch to compare availability, geometry and the common-clock versus ISB models.</p><button type="button" id="mc-start">Solve current epoch</button>';panels.compare.append(empty);get('mc-start').onclick=()=>get('mc-run').click();
    const metrics=document.createElement('div');metrics.id='mc-compare-metrics';metrics.className='mc-summary-metrics';get('mc-config-table').before(metrics);const overview=document.createElement('article');overview.className='academic-panel';overview.id='mc-receiver-overview';overview.innerHTML='<h3>Selected receiver solution</h3><div id="mc-receiver-metrics" class="metrics"></div><h3>RINEX code observations</h3><div id="mc-overview-observations"></div>';metrics.before(overview);
    const tableHint=document.createElement('p');tableHint.className='mc-table-hint';tableHint.textContent='Swipe the table to see rank, DOP and residuals.';get('mc-config-table').after(tableHint);
    const models=document.createElement('div');models.id='mc-model-cards';models.className='mc-model-cards';get('mc-abc').before(models);
    const fullABC=document.createElement('details');fullABC.className='mc-disclosure';fullABC.innerHTML='<summary>Full Model A / B / C numerical comparison</summary>';get('mc-abc').before(fullABC);fullABC.append(get('mc-abc'));
    const inspectContent=document.createElement('div');inspectContent.id='mc-inspect-content';inspectContent.hidden=true;inspectContent.innerHTML='<p id="mc-inspect-status" class="mc-series-summary" role="status"></p>';
    setup.append(host.querySelector('.mc-selection'));
    const configLabel=get('mc-config').closest('label');configLabel.firstChild.textContent='Positioning configuration';
    const inspectEmpty=document.createElement('p');inspectEmpty.id='mc-inspect-empty';inspectEmpty.className='mc-empty';inspectEmpty.textContent='Solve the current epoch first, then choose a configuration to inspect its state, satellite geometry and design matrix.';panels.inspect.append(inspectEmpty,inspectContent);
    const stateDetails=document.createElement('details');stateDetails.className='mc-disclosure';stateDetails.innerHTML='<summary>Complete estimated position and clock state</summary>';stateDetails.append(get('mc-state'));
    const chartGrid=host.querySelector('.mc-charts');chartGrid.classList.add('mc-inspect-charts');
    const dop=get('mc-dop').closest('article'),comparisons=document.createElement('section');comparisons.className='mc-comparisons';
    comparisons.innerHTML='<h3>Single- and Multi-Constellation Comparison</h3><p>GPS, Galileo and BeiDou are evaluated separately, in pairs and together at the same epoch. The first three groups are single-constellation solutions; the remaining four combine constellations with estimated inter-system biases.</p><div class="mc-charts mc-comparison-charts"><article><h4>Satellite Availability</h4><p class="mc-small-note">Observed satellites and observations accepted by the positioning model.</p><div id="mc-availability" class="plot" role="img" aria-label="Observed and usable satellite counts for seven configurations"></div></article></div>';
    dop.querySelector('h4').textContent='Geometry and Model Fit';
    const selector=document.createElement('label');selector.className='mc-metric-label';selector.innerHTML='Comparison indicator<select id="mc-comparison-metric"><option value="dop">Position, horizontal and vertical DOP</option><option value="residual">Residual RMS</option><option value="redundancy">Observation redundancy</option></select>';get('mc-dop').before(selector);comparisons.querySelector('.mc-charts').append(dop);
    const comparisonInterpretation=document.createElement('p');comparisonInterpretation.id='mc-comparison-note';comparisonInterpretation.className='mc-small-note';dop.append(comparisonInterpretation);metrics.after(comparisons);
    const comparisonKey=document.createElement('p');comparisonKey.className='mc-small-note';comparisonKey.textContent='G = GPS; E = Galileo; C = BeiDou. A plus sign denotes a combined solution. Hover over a bar for its value; select a legend entry to hide or show a series.';comparisons.append(comparisonKey);
    const availabilityNote=document.createElement('p');availabilityNote.className='mc-small-note';availabilityNote.textContent='Usable observations pass the current mask and model validation. A larger count alone does not establish a more accurate position.';get('mc-availability').after(availabilityNote);
    const numerical=document.createElement('details');numerical.className='mc-disclosure';numerical.innerHTML='<summary>Full numerical comparison and solution status</summary>';get('mc-config-table').before(numerical);numerical.append(get('mc-config-table'),tableHint);
    const next=document.createElement('div');next.className='mc-next-actions';next.innerHTML='<div><strong>Continue your analysis</strong><p>Inspect the numerical solution or compare multiple observation epochs.</p></div><button type="button" data-next="inspect">View worked solution</button><button type="button" data-next="series">Analyse epoch series</button>';get('mc-results').append(next);next.querySelectorAll('button').forEach(b=>b.onclick=()=>{selectPane(b.dataset.next);document.getElementById('spp-multi-nav')?.scrollIntoView({block:'start'})});
    const isbs=document.createElement('article');isbs.innerHTML='<h4>Effective Inter-System Biases</h4><div id="mc-isb-summary"></div><p class="mc-small-note">Clock differences include receiver code-delay differences and remaining time-system offsets. They are not independently calibrated time-transfer measurements.</p>';chartGrid.append(isbs);
    const worked = document.createElement('section');
    worked.id = 'mc-worked';
    inspectContent.append(worked, chartGrid, stateDetails);
    for(const id of ['mc-observations','mc-iterations'])inspectContent.append(get(id).closest('details'));
    const series=lab.querySelector('.mc-series');panels.series.append(series);series.querySelector('.mc-lab-controls').classList.add('mc-series-controls');
    get('mc-series-config').innerHTML='<option value="all">Fair comparison: all seven configurations</option><option value="selected">Selected configuration only</option>';get('mc-series-config').value='all';
    const statistics=document.createElement('details');statistics.className='mc-disclosure';statistics.innerHTML='<summary>Full numerical statistics and reference-relative RMSE</summary>';get('mc-statistics').before(statistics);statistics.append(get('mc-statistics'));get('mc-series-results').append(statistics);
    const seriesSummary=document.createElement('div');seriesSummary.id='mc-series-summary';seriesSummary.className='mc-series-summary';get('mc-series-results').prepend(seriesSummary);
    const diagnostics=document.createElement('details');diagnostics.id='mc-series-diagnostics';diagnostics.className='mc-disclosure';diagnostics.innerHTML='<summary>Numerical convergence, quality checks and unavailable epochs</summary><div id="mc-quality-summary"></div><div id="mc-rejection-reasons"></div>';seriesSummary.after(diagnostics);
    const reminder=document.createElement('p');reminder.className='mc-small-note';reminder.textContent='ENU values use the approximate RINEX header reference. Precision describes spread about the mean; absolute positioning accuracy requires a surveyed reference.';seriesSummary.after(reminder);
    const field=document.createElement('label');field.className='mc-metric-label';field.innerHTML='Series indicator<select id="mc-series-field"></select>';get('mc-series-metric').closest('label').after(field);
    const graphControls=document.createElement('div');graphControls.className='mc-graph-controls';get('mc-series-metric').closest('label').before(graphControls);graphControls.append(get('mc-series-metric').closest('label'),field);
    const seriesKey=document.createElement('p');seriesKey.className='mc-small-note';seriesKey.textContent='G = GPS; E = Galileo; C = BeiDou. Configuration colours stay consistent across the series graphs. Select one indicator for a clear comparison, or all indicators for a detailed view.';get('mc-series-plot').before(seriesKey);
    const repeatability=document.createElement('article');repeatability.className='mc-repeatability';repeatability.innerHTML='<h4>Position Repeatability Across Configurations</h4><label class="mc-metric-label">Summary indicator<select id="mc-repeatability-metric"><option value="sd">Spread about the mean (population standard deviation)</option><option value="rmse">RMSE relative to the approximate header coordinate</option></select></label><p id="mc-matched-epochs" class="mc-small-note"></p><div id="mc-repeatability" class="plot" role="img" aria-label="Matched-epoch position comparison across constellations"></div>';get('mc-scatter').after(repeatability);
    const fair=document.createElement('article');fair.className='mc-repeatability mc-fair-comparison';fair.innerHTML='<div class="section-label">Matched-epoch scientific comparison</div><h4>Single vs Multi-Constellation SPP Summary</h4><p class="mc-small-note">GPS, Galileo, BeiDou, dual-constellation and triple-constellation solutions are compared only on epochs where all seven configurations converge. The same elevation mask, correction switches and weighting model are used throughout.</p><label class="mc-metric-label">Summary graph<select id="mc-fair-metric"><option value="cep50">CEP50 (mean-centred)</option><option value="twoDrms">2DRMS (mean-centred)</option><option value="r95">R95 (mean-centred)</option><option value="pdop">Mean PDOP</option><option value="satellites">Mean usable observations</option><option value="redundancy">Mean redundancy</option></select></label><p id="mc-fair-note" class="mc-small-note"></p><div id="mc-fair-summary" class="plot" role="img" aria-label="Fair single versus multi constellation positioning comparison"></div><div id="mc-fair-table"></div>';repeatability.before(fair);
    const radial=document.createElement('details');radial.className='mc-disclosure';radial.innerHTML='<summary>Matched-epoch horizontal repeatability: CEP50, 2DRMS and R95</summary><p class="mc-small-note">Every row uses the same epochs shared by all requested configurations. Each configuration is centred on its own mean. CEP50 is the median radial distance; R95 uses the nearest-rank 95th percentile; 2DRMS uses population standard deviations (division by N).</p><div id="mc-matched-radii"></div>';repeatability.append(radial);
    host.querySelectorAll('.mc-charts article, .mc-repeatability').forEach(card => card.classList.add('figure-panel'));
    // One common six-view navigation; no nested chapter or experiment tab strips.
    for(const id of ['correction','map','task']){const panel=document.createElement('div');panel.id='mc-pane-'+id;panel.className='mc-result-pane';lab.append(panel)}
    get('mc-pane-correction').innerHTML='<section class="academic-panel"><div class="section-label">Physical observation model</div><h3>Applied Correction Models</h3><p>Use the shared six correction switches above. Each change re-solves the measured observations. The table reports the first linearization, not an independent error budget.</p><div id="mc-correction-data"></div><div id="mc-correction-theory"></div></section>';
    get('mc-pane-task').innerHTML='<section class="academic-panel"><h3>Multi-Constellation SPP Laboratory Task</h3><ol><li>Compare single, dual and triple constellation configurations at the same epoch and mask.</li><li>Reproduce the 12-step numerical solution and explain each clock and ISB state.</li><li>Toggle correction models independently and compare the resulting positions, residuals and DOP.</li><li>Calculate an epoch series. Report ENU, horizontal RMSE, CEP50, 2DRMS and R95; explain the reference limitations.</li><li>Compare the common-clock and estimated-ISB models and export the results.</li></ol></section>';
    const accuracy=document.createElement('article');accuracy.id='mc-accuracy-panel';accuracy.className='accuracy-chart spp-map-panel';accuracy.innerHTML=`<div class="section-label">Receiver position and empirical accuracy</div><h3>Multi-Constellation Receiver Position</h3><div class="spp-map-actions"><button id="mc-map-current" type="button">Current solution</button><button id="mc-map-reference" type="button">Reference location</button><button id="mc-map-home" type="button">Fit all positions</button></div><div class="spp-map-actions"><button id="mc-reference-view" type="button" aria-pressed="true" class="active">Reference-centred accuracy</button><button id="mc-centered-view" type="button" aria-pressed="false">Mean-centred repeatability</button></div><div id="mc-map-statistics" class="map-statistics"></div><div id="mc-map" aria-label="Interactive geographic map of computed receiver positions"></div><p class="mc-small-note" id="mc-map-note">Street basemap requires internet. Computed markers and circles remain available without tiles. Circles require at least two successful epochs.</p><h3>Horizontal Position Error Distribution</h3><div id="mc-accuracy-scatter" class="plot"></div><p class="mc-small-note">CEP50 and R95 are empirical radial percentiles; 2DRMS is twice the horizontal RMS distance from the chosen centre. The RINEX reference is approximate, not surveyed truth.</p></article>`;
    get('mc-pane-map').append(accuracy);initAccuracy();
    // Replace all analytical select menus with visible, keyboard-operable button choices.
    host.querySelectorAll('select').forEach(makeChoices);
    host.addEventListener('toggle',()=>{charts.flush();window.SPPStudio?.resize()},true);
    selectPane('compare');
  }
  const paneTitles={compare:'Observations and current SPP solution',inspect:'Positioning mathematics',correction:'Correction models',map:'Live position map',series:'Accuracy and statistics',task:'Laboratory exercise'};
  function selectPane(value){
    if(!paneTitles[value])return;pane=value;
    for(const id of Object.keys(paneTitles))get('mc-pane-'+id).hidden=id!==pane;
    document.querySelectorAll('[data-multi-view]').forEach(b=>{const on=b.dataset.multiView===pane;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on))});
    get('mc-view-title').textContent=paneTitles[pane];
    if(pane==='inspect')renderWorkedSolution();
    if(pane==='map'||pane==='series'){const target=pane==='map'?get('mc-pane-map'):get('mc-pane-series');target.append(get('mc-accuracy-panel'));renderAccuracy()}
    if(pane==='correction')renderCorrections();
    charts.flush();window.SPPStudio?.resize();
  }
  function makeChoices(select){
    const group=document.createElement('div');group.className='mc-choice-group';group.setAttribute('role','group');group.setAttribute('aria-label',select.closest('label')?.firstChild?.textContent?.trim()||select.id);
    select.hidden=true;select.after(group);
    function sync(){group.innerHTML='';for(const option of select.options){const b=document.createElement('button');b.type='button';b.textContent=option.textContent;b.classList.toggle('active',option.selected);b.setAttribute('aria-pressed',String(option.selected));b.onclick=()=>{select.value=option.value;select.dispatchEvent(new Event('change',{bubbles:true}));sync()};group.append(b)}}
    new MutationObserver(sync).observe(select,{childList:true,subtree:true});select.addEventListener('change',sync);sync();
  }
  async function show(){
    selectPane(pane);invalidate();if(!payload&&!busy)run();
    if(!content){try{const [lessons]=await Promise.all([fetch(get('spp-multi-content').dataset.src).then(r=>{if(!r.ok)throw Error('Theory unavailable');return r.json()}),window.SPPMath.ready().catch(()=>{})]);content=lessons;renderCorrections();if(pane==='inspect')renderWorkedSolution()}catch(error){get('mc-correction-theory').textContent=error.message}}
  }
  function contextChanged(){invalidate();if(!get('view-multi').hidden&&!busy&&!payload)run()}
  function renderCorrections(){
    const r=payload?.configurations.find(x=>x.configuration===get('mc-config').value);const host=get('mc-correction-data');if(!host)return;
    if(!r?.ok){host.textContent=r?.error||'Solve the selected epoch to inspect applied correction terms.'}else{const rows=r.first_linearization?.observations||[];host.innerHTML='<p>Selected configuration: '+safe(label(r.configuration))+'</p>'+table(['Correction','Applied'],Object.entries(r.corrections||{}).map(([k,v])=>[k,v?'ON':'OFF']))+'<h4>Per-satellite corrections at the first linearization</h4>'+table(['Satellite','Satellite clock [m]','Ionosphere [m]','Troposphere [m]','Group delay [m]','Corrected code [m]'],rows.map(a=>[a.sat,number(a.clock_m,4),number(a.iono_m,4),number(a.tropo_m,4),number(a.bias_m,4),number(a.corrected_m,3)]))+'<p>Satellite clock includes the enabled periodic relativistic component. Earth rotation changes satellite coordinates rather than adding a separate column here. Disabled terms are not applied. The same switch state is used for every constellation in a fair comparison. See Positioning mathematics for the calculation.</p>'}
    if(content&&!get('mc-correction-theory').children.length){const topics=content[2].lessons.slice(0,3).concat(content[3].lessons.slice(0,3));get('mc-correction-theory').innerHTML=topics.map(l=>`<article class="academic-panel"><h4>${safe(l.title)}</h4><p>${safe(l.definition)}</p><div class="formula-board"><div class="equation">${window.SPPMath.render(l.formula_tex)}</div></div>${window.SPPMath.terms(l.terms)}<p>${safe(l.explanation)}</p></article>`).join('')}
  }
  function invalidate(){
    if(!get('mc-weight'))return;
    const next=key(),index=Number(get('epoch').value),timestamp=(meta.epochs?.[index]||'').replace('T',' ');get('mc-context').textContent=`Epoch ${index+1} of ${meta.epoch_count} / ${timestamp} GPS / ${get('mask').value}\u00b0 elevation mask`;
    if(activeKey&&activeKey!==next){generation++;charts.clear();payload=null;seriesData={};get('mc-results').hidden=true;get('mc-compare-empty').hidden=false;get('mc-inspect-content').hidden=true;get('mc-inspect-empty').hidden=false;get('mc-series-results').hidden=true;get('mc-status').textContent='Settings changed. Recalculate to use the current epoch, mask, correction settings and weights.';setBusy(false);get('mc-export').disabled=true}
    activeKey=next;if(pane==='map'||pane==='series')renderAccuracy();if(pane==='correction')renderCorrections();
  }
  function setBusy(value){busy=value;get('mc-start').disabled=value;get('mc-lab').setAttribute('aria-busy',String(value));get('mc-run').disabled=value;get('mc-series-run').disabled=value;get('mc-stop').hidden=!value}
  async function run(){
    if(busy)return;invalidate();const token=++generation,params=context();setBusy(true);get('mc-status').textContent='Solving seven matched configurations and the common-clock experiment…';
    try{const data=await api('/api/spp/multi-experiment',params);if(token!==generation)return;payload=data;get('mc-results').hidden=false;get('mc-export').disabled=false;renderExperiment();get('mc-status').textContent=`${data.configurations.filter(r=>r.ok).length} / 7 configurations converged. Failures are retained with their reasons.`}
    catch(error){if(token===generation)get('mc-status').textContent=error.message}
    finally{if(token===generation)setBusy(false)}
  }
  function renderExperiment(){
    get('mc-compare-empty').hidden=true;
    const combined=payload.configurations[6];
    get('mc-compare-metrics').innerHTML=[['Configurations converged',payload.configurations.filter(r=>r.ok).length+' / 7'],['GEC usable observations',combined.count??'Unavailable'],['GEC position DOP',combined.ok?number(combined.dop.PDOP):'Unavailable'],['GEC estimated states',combined.unknown_count]].map(([name,value])=>`<article class="metric"><span>${safe(name)}</span><strong>${safe(value)}</strong></article>`).join('');
    get('mc-config-table').innerHTML=table(['Configuration','Observed','Usable','Unknowns','Rank','Redundancy','PDOP','Residual RMS [m]','Status'],payload.configurations.map(r=>[label(r.configuration),r.observed_count,r.count,r.unknown_count,r.rank??'—',r.redundancy,r.ok?number(r.dop.PDOP):'—',r.ok?number(r.residual_rms_m):'—',r.ok?'Converged':r.error]));
    const models=[payload.configurations[0],payload.common_clock,payload.configurations[6]];
    get('mc-abc').innerHTML=table(['Model','Configuration','Unknowns','ISBs estimated','Residual RMS [m]','East [m]','North [m]','Up [m]'],models.map((r,i)=>['ABC'[i],label(r.configuration),r.unknown_count,i===2?'Yes':i===0?'Not required':'No',r.ok?number(r.residual_rms_m):r.error,...[0,1,2].map(j=>r.ok?number(r.enu_m[j]):'—')]));
    get('mc-model-cards').innerHTML=models.map((r,i)=>`<article class="mc-model-card"><span class="mc-model-code">Model ${'ABC'[i]}</span><h4>${['GPS baseline','Common clock','ISBs estimated'][i]}</h4><p>${safe(label(r.configuration))}</p><strong>${r.ok?number(r.residual_rms_m)+'<small> m residual RMS</small>':'Unavailable'}</strong><span>${r.unknown_count} unknowns${i===2?' / relative clocks estimated':''}</span>${r.ok?'':`<p class="mc-model-error">${safe(r.error)}</p>`}</article>`).join('');
    const b=models[1],c=models[2];get('mc-finding').textContent=b.ok&&c.ok?`Computed at this epoch: releasing the common-clock constraint changes the GEC position by ${number(Math.hypot(...c.ecef_m.map((v,i)=>v-b.ecef_m[i])))} m. Compare this model effect with the residuals and geometry; it does not establish an improvement in surveyed accuracy.`:'One or more comparison models failed. Inspect the configuration and validation information before drawing a conclusion.';
    renderGeometryComparison();renderSelected();renderCorrections();renderAccuracy();
  }
  function renderGeometryComparison(){
    if(!payload)return;
    const all=configs.map(s=>payload.configurations.find(r=>r.configuration===s)),metric=get('mc-comparison-metric').value;
    const base={barmode:'group',xaxis:{type:'category',categoryorder:'array',categoryarray:categories,tickfont:{size:12},tickangle:-30},margin:{l:60,r:12,t:15,b:70},legend:{orientation:'h',y:1.12,font:{size:11}}};
    queueChart('mc-availability',()=>plot('mc-availability',[['observed_count','Observed','#527f9c'],['count','Usable','#8bdbac']].map(([field,name,color])=>({type:'bar',name,x:categories,customdata:configs.map(label),y:all.map(r=>r?.[field]??null),marker:{color},hovertemplate:'%{customdata}<br>'+name+': %{y}<extra></extra>'})),{...base,yaxis:{title:'Satellite observations [1]',rangemode:'tozero',dtick:Math.max(1,Math.ceil(Math.max(...all.map(r=>r?.observed_count||0))/6)),tickfont:{size:12},titlefont:{size:13}}}));
    const fields=metric==='dop'?['PDOP','HDOP','VDOP']:metric==='residual'?['residual_rms_m']:['redundancy'];
    const traces=fields.map((field,i)=>({type:'bar',name:metric==='residual'?'Residual RMS':metric==='redundancy'?'Redundancy':field,x:categories,customdata:configs.map(label),y:all.map(r=>r?.ok?(metric==='dop'?r.dop[field]:r[field]):null),marker:{color:metric==='dop'?['#70dce6','#a9a0ee','#ffc45b'][i]:configs.map(s=>configColors[s])},hovertemplate:'%{customdata}<br>%{y:.3f}'+(metric==='residual'?' m':'')+'<extra>%{fullData.name}</extra>'}));
    queueChart('mc-dop',()=>plot('mc-dop',traces,{...base,yaxis:{tickfont:{size:12},titlefont:{size:13},title:metric==='dop'?'Unweighted geometric DOP [1]':metric==='residual'?'Residual RMS [m]':'Usable observations minus unknowns [1]',rangemode:'tozero'},showlegend:metric==='dop',annotations:all.some(r=>r?.ok)?[]:[{text:'No valid solutions at this mask.',xref:'paper',yref:'paper',x:.5,y:.5,showarrow:false}]}));
    const failed=all.filter(r=>!r?.ok).map(r=>r?.configuration).filter(Boolean);
    get('mc-comparison-note').textContent=(metric==='dop'?'DOP describes satellite geometry: smaller values indicate less geometric amplification of measurement errors.':metric==='residual'?'Residual RMS measures fit to the accepted observations, not position accuracy. Each configuration may use different satellites; zero redundancy can give near-zero residuals.':'Redundancy equals usable observations minus estimated unknowns. A full-rank solution with zero redundancy has no extra observations to test its residual fit.')+(failed.length?' No solution for '+failed.map(label).join(', ')+': see the numerical comparison for reasons.':'');
  }
  function renderWorkedSolution(){
    if (pane !== 'inspect' || !payload) return;
    const selected = payload.configurations.find(row => row.configuration === get('mc-config').value);
    if (window.SPPMultiWorked?.render) window.SPPMultiWorked.render(get('mc-worked'),selected);
    else get('mc-worked').innerHTML='<div class="mc-empty"><strong>Worked solution module unavailable</strong><p>The numerical comparison remains usable, but the step-by-step renderer did not load.</p></div>';
  }
  function renderSelected(){
    if(!payload)return;get('mc-inspect-content').hidden=false;get('mc-inspect-empty').hidden=true;const r=payload.configurations.find(x=>x.configuration===get('mc-config').value);
    renderWorkedSolution();
    get('mc-receiver-metrics').innerHTML=r.ok?[['Configuration',label(r.configuration)],['Latitude [°]',number(r.geodetic.lat_deg,8)],['Longitude [°]',number(r.geodetic.lon_deg,8)],['Height [m]',number(r.geodetic.height_m,3)],['Satellites used',r.count],['Position DOP',number(r.dop.PDOP)],['Unknown states',r.unknown_count],['Residual RMS [m]',number(r.residual_rms_m)]].map(([k,v])=>`<article class="metric"><span>${safe(k)}</span><strong>${safe(v)}</strong></article>`).join(''):`<p>${safe(r.error)}</p>`;
    get('mc-overview-observations').innerHTML=r.ok?table(['Satellite','Code','Pseudorange [m]','Azimuth [°]','Elevation [°]','Residual [m]'],r.satellites.map(s=>[s.sat,s.code,number(s.pseudorange_m,3),number(s.az_deg,2),number(s.el_deg,2),number(s.residual_m,3)])):'';
    get('mc-inspect-status').textContent=r.ok?`${label(r.configuration)} / ${r.count} usable observations / ${r.unknown_count} states / rank ${r.rank} / residual RMS ${number(r.residual_rms_m)} m`:`${label(r.configuration)}: ${r.error}`;
    get('mc-exclusions').innerHTML=table(['Excluded satellite','Validation reason'],(r.rejected||[]).map(s=>[s.sat,s.reason]));
    get('mc-isb-summary').innerHTML=r.ok?(Object.keys(r.isb).length?Object.entries(r.isb).map(([system,value])=>`<div class="mc-isb-value"><span>${safe(systems[system])} minus ${safe(systems[r.reference_system])}</span><strong>${number(value.metres,4)} <small>m</small></strong><span>${number(value.nanoseconds,3)} ns</span></div>`).join(''):'<p>This single-constellation solution estimates its own receiver clock and requires no inter-system bias.</p>'):'<p>No bias estimate is available for this configuration.</p>';
    if(!r.ok){get('mc-state').textContent=r.error;for(const id of ['mc-observations','mc-matrix','mc-iterations'])get(id).replaceChildren();queueChart('mc-sky',()=>{if(window.Plotly)Plotly.purge(get('mc-sky'));get('mc-sky').textContent='Selected configuration unavailable.'});return}
    get('mc-state').innerHTML=table(['State parameter','Estimate','Interpretation'],r.unknowns.map((name,i)=>[name,number(r.state[i],4)+' m',i<3?'Earth-fixed position':i===3?'Effective '+systems[r.reference_system]+' clock':systems[r.configuration[i-3]]+' minus '+systems[r.reference_system]+' effective clock']));
    if(r.redundancy===0)get('mc-state').insertAdjacentHTML('beforeend','<p class="mc-note">Zero redundancy: a near-zero fitted residual does not demonstrate positioning accuracy or support a residual-variance estimate.</p>');
    get('mc-observations').innerHTML=table(['Satellite','Code','Pseudorange [m]','Azimuth [deg]','Elevation [deg]','Residual [m]'],r.satellites.map(s=>[s.sat,s.code,number(s.pseudorange_m,3),number(s.az_deg,2),number(s.el_deg,2),number(s.residual_m,3)]));
    get('mc-matrix').innerHTML='<h4>H: unweighted design matrix</h4>'+table(['Satellite',...r.unknowns],r.H.map((row,i)=>[r.satellites[i].sat,...row.map(v=>number(v,6))]));
    get('mc-iterations').innerHTML=table(['Iteration','Position update [m]','Rank',...r.unknowns.map(s=>'Delta '+s+' [m]')],r.iterations.map(it=>[it.iteration,number(it.position_update_m,6),it.rank,...it.delta.map(v=>number(v,6))]));
    queueChart('mc-sky',()=>plot('mc-sky',[...r.configuration].map(system=>{const sats=r.satellites.filter(s=>s.system===system);return {type:'scatterpolar',mode:'markers+text',name:systems[system],r:sats.map(s=>90-s.el_deg),theta:sats.map(s=>s.az_deg),text:sats.map(s=>s.sat),textposition:'top center',marker:{color:GNSS_COLORS[system],size:8},textfont:{color:GNSS_COLORS[system]},hovertemplate:'%{text}<br>Zenith distance %{r:.1f}°<br>Azimuth %{theta:.1f}°<extra></extra>'}}),{polar:{bgcolor:'#102338',angularaxis:{rotation:90,direction:'clockwise',gridcolor:'#345369'},radialaxis:{range:[0,90],tickvals:[0,30,60,90],ticktext:['90°','60°','30°','0°'],gridcolor:'#345369'}},margin:{l:40,r:40,t:30,b:40},legend:{orientation:'h'}}));
    window.SPPStudio?.resize();
  }
  async function runSeries(){
    if(busy)return;invalidate();const params=context(),length=Number(get('mc-epochs').value);
    if(!Number.isInteger(length)||length<2||length>meta.epoch_count){get('mc-series-status').textContent='Choose an integer epoch count between 2 and '+meta.epoch_count;return}
    const token=++generation,chosen=get('mc-series-config').value==='all'?configs:[get('mc-config').value],stop=Math.min(meta.epoch_count,params.epoch+length);seriesData={};seriesConfigurations=[...chosen];get('mc-series-results').hidden=true;setBusy(true);
    for(const configuration of chosen)seriesData[configuration]=[];
    try{
      // Keep each 25-epoch working set in the bounded satellite-geometry cache.
      for(let start=params.epoch;start<stop;start+=25){
        for(const configuration of chosen){
          const data=await api('/api/spp/multi-series',{...params,systems:configuration,start,stop:Math.min(start+25,stop)});
          if(token!==generation)return;
          seriesData[configuration].push(...data.results);
          get('mc-series-status').textContent=`${label(configuration)}: ${seriesData[configuration].length} / ${stop-params.epoch} epochs. Comparing ${chosen.length} configuration(s) in shared epoch batches.`;
          get('mc-export').disabled=false;
        }
        get('mc-series-results').hidden=false;renderSeries();
        await new Promise(resolve=>setTimeout(resolve,0));
        if(token!==generation)return;
      }
      get('mc-series-status').textContent=`Completed ${chosen.length} configuration(s), epochs ${params.epoch+1}–${stop}. Failed epochs are excluded from statistics and shown as gaps.`;
    }catch(error){if(token===generation){get('mc-series-status').textContent=error.message;if(Object.values(seriesData).some(rows=>rows.length)){get('mc-series-results').hidden=false;renderSeries()}}}
    finally{if(token===generation)setBusy(false)}
  }
  function renderSeries(){
    const entries=Object.entries(seriesData).map(([name,rows])=>[name,rows.slice()]);if(!entries.length)return;get('mc-series-summary').textContent=`${entries.length} configuration(s) / ${entries.reduce((n,[,rows])=>n+rows.filter(r=>r.ok).length,0)} successful solutions / ${entries.reduce((n,[,rows])=>n+rows.filter(r=>!r.ok).length,0)} failed epochs`;const metric=get('mc-series-metric').value;
    const options={dop:['PDOP','HDOP','VDOP'],redundancy:['count','redundancy'],enu:['E','N','U'],isb:['B_E','B_C']},fieldSelect=get('mc-series-field');
    if(fieldSelect.dataset.metric!==metric){fieldSelect.innerHTML=options[metric].map(f=>`<option value="${f}">${({count:'Usable observations',redundancy:'Observation redundancy',E:'East',N:'North',U:'Up',B_E:'Galileo relative to the reference clock',B_C:'BeiDou relative to the reference clock'})[f]||f}</option>`).join('')+'<option value="all">All indicators (detailed view)</option>';fieldSelect.dataset.metric=metric}
    const rows=entries.map(([name,all])=>{const good=all.filter(r=>r.ok),N=good.length;if(!N)return [label(name),0,all.length,...Array(8).fill('Unavailable')];const means=[0,1,2].map(i=>good.reduce((a,r)=>a+r.enu_m[i],0)/N),sd=means.map((m,i)=>Math.sqrt(good.reduce((a,r)=>a+(r.enu_m[i]-m)**2,0)/N));return [label(name),N,all.length-N,...means.map(v=>number(v)),...sd.map(v=>number(v)),number(Math.sqrt(good.reduce((a,r)=>a+r.enu_m[0]**2+r.enu_m[1]**2,0)/N)),number(Math.sqrt(good.reduce((a,r)=>a+r.enu_m.reduce((s,v)=>s+v*v,0),0)/N))]});
    get('mc-statistics').innerHTML='<p class="mc-note">ENU is relative to the approximate header coordinate. Sigma is population spread about the successful-epoch mean; it is a repeatability measure.</p>'+table(['Configuration','Successful','Failed','Mean E [m]','Mean N [m]','Mean U [m]','Sigma E [m]','Sigma N [m]','Sigma U [m]','Header-relative H RMSE [m]','Header-relative 3D RMSE [m]'],rows);
    queueChart('mc-series-plot',()=>{
      const traces=[];for(const [name,all] of entries){const available=metric==='isb'?[...name.slice(1)].map(s=>'B_'+s):options[metric],fields=fieldSelect.value==='all'?available:available.filter(f=>f===fieldSelect.value);fields.forEach(field=>traces.push({type:'scatter',mode:all.length===1?'markers':'lines',name:(name.length===1?label(name):[...name].join(' + '))+(fieldSelect.value==='all'?' / '+field:''),line:{color:configColors[name],width:name==='GEC'?3:1.8,dash:fieldSelect.value==='all'?['solid','dash','dot'][options[metric].indexOf(field)%3]:'solid'},marker:{color:configColors[name]},x:all.map(r=>r.epoch_gps),y:all.map(r=>!r.ok?null:metric==='dop'?r.dop[field]:metric==='enu'?r.enu_m[['E','N','U'].indexOf(field)]:metric==='isb'?r.isb[field.slice(2)]?.metres??null:r[field]),connectgaps:false,hovertemplate:'%{x}<br>%{y:.4f}<extra>%{fullData.name}</extra>'}))}
      get('mc-series-field').setAttribute('aria-label','Series indicator');
      const units={dop:'Position DOP [1]',redundancy:'Count [1]',enu:'Reference-relative ENU [m]',isb:'Effective ISB [m]'};
      return plot('mc-series-plot',traces,{xaxis:{title:'Observation epoch [GPS]'},yaxis:{title:units[metric]},legend:{orientation:'h'},margin:{l:70,r:20,t:20,b:100},annotations:traces.length?[]:[{text:'No requested configuration estimates this ISB parameter.',xref:'paper',yref:'paper',x:.5,y:.5,showarrow:false}]});
    });
    get('mc-scatter').hidden=metric!=='enu';if(metric==='enu')queueChart('mc-scatter',()=>plot('mc-scatter',entries.map(([name,all])=>({type:'scatter',mode:'markers',name:name.length===1?label(name):[...name].join(' + '),x:all.filter(r=>r.ok).map(r=>r.enu_m[0]),y:all.filter(r=>r.ok).map(r=>r.enu_m[1]),marker:{size:5,color:configColors[name]}})),{xaxis:{title:'East [m]'},yaxis:{title:'North [m]',scaleanchor:'x',scaleratio:1},margin:{l:65,r:20,t:15,b:60}}));
    renderRepeatability();renderFairComparison();renderAccuracy();
  }
  function renderFairComparison(){
    const host=get('mc-fair-summary'),note=get('mc-fair-note'),tableHost=get('mc-fair-table'),radiiHost=get('mc-matched-radii');
    if(!host||!note||!tableHost)return;
    const ready=configs.every(name=>Array.isArray(seriesData[name])&&seriesData[name].length);
    if(!ready){note.textContent='Run the fair comparison for all seven configurations to generate the matched-epoch summary.';tableHost.replaceChildren();if(radiiHost)radiiHost.replaceChildren();queueChart('mc-fair-summary',()=>{if(window.Plotly)Plotly.purge(host);host.textContent='Calculate all seven configurations to compare single and multi-constellation SPP fairly.'});return}
    const maps=configs.map(name=>new Map((seriesData[name]||[]).filter(r=>r.ok&&Array.isArray(r.enu_m)&&r.enu_m.every(Number.isFinite)).map(r=>[r.epoch_index,r])));
    const shared=[...maps[0].keys()].filter(index=>maps.every(map=>map.has(index)));
    if(shared.length<2){note.textContent=`Only ${shared.length} epoch(s) are successful in all seven configurations. At least two matched epochs are required.`;tableHost.replaceChildren();if(radiiHost)radiiHost.replaceChildren();queueChart('mc-fair-summary',()=>{if(window.Plotly)Plotly.purge(host);host.textContent='Not enough common successful epochs for a fair summary.'});return}
    const median=values=>{const n=values.length,m=Math.floor(n/2);return n%2?values[m]:(values[m-1]+values[m])/2};
    const nearest=(values,p)=>values[Math.max(0,Math.min(values.length-1,Math.ceil(p*values.length)-1))];
    const metrics=configs.map((name,k)=>{
      const rows=shared.map(i=>maps[k].get(i));
      const meanE=rows.reduce((a,r)=>a+r.enu_m[0],0)/rows.length,meanN=rows.reduce((a,r)=>a+r.enu_m[1],0)/rows.length;
      const sigmaE=Math.sqrt(rows.reduce((a,r)=>a+(r.enu_m[0]-meanE)**2,0)/rows.length),sigmaN=Math.sqrt(rows.reduce((a,r)=>a+(r.enu_m[1]-meanN)**2,0)/rows.length);
      const radial=rows.map(r=>Math.hypot(r.enu_m[0]-meanE,r.enu_m[1]-meanN)).sort((a,b)=>a-b);
      const finiteMean=field=>{const v=rows.map(field).filter(Number.isFinite);return v.length?v.reduce((a,b)=>a+b,0)/v.length:null};
      return {name,cep50:median(radial),twoDrms:2*Math.sqrt(sigmaE*sigmaE+sigmaN*sigmaN),r95:nearest(radial,.95),pdop:finiteMean(r=>r.dop?.PDOP),satellites:finiteMean(r=>r.count),redundancy:finiteMean(r=>r.redundancy),sigmaE,sigmaN};
    });
    const params=context();note.textContent=`${shared.length} matched successful epochs · same ${params.mask}° mask · same correction-switch state · ${params.weighting==='equal'?'equal':'elevation'} weighting. Precision statistics are mean-centred and therefore measure repeatability, not surveyed absolute accuracy.`;
    tableHost.innerHTML=table(['Configuration','Matched epochs','CEP50 [m]','2DRMS [m]','R95 [m]','Mean PDOP','Mean usable obs.','Mean redundancy'],metrics.map(m=>[label(m.name),shared.length,number(m.cep50,3),number(m.twoDrms,3),number(m.r95,3),number(m.pdop,3),number(m.satellites,2),number(m.redundancy,2)]));
    if(radiiHost)radiiHost.innerHTML=table(['Configuration','Matched epochs','CEP50 [m]','2DRMS [m]','R95 [m]'],metrics.map(m=>[label(m.name),shared.length,number(m.cep50,3),number(m.twoDrms,3),number(m.r95,3)]));
    const metric=get('mc-fair-metric')?.value||'cep50';
    const names={cep50:'CEP50',twoDrms:'2DRMS',r95:'R95',pdop:'Mean PDOP',satellites:'Mean usable observations',redundancy:'Mean redundancy'};
    const units={cep50:'m',twoDrms:'m',r95:'m',pdop:'',satellites:'observations',redundancy:'observations minus unknowns'};
    queueChart('mc-fair-summary',()=>plot('mc-fair-summary',[{type:'bar',name:names[metric],x:configs.map(s=>[...s].join('+')),customdata:configs.map(label),y:metrics.map(m=>m[metric]),marker:{color:configs.map(s=>configColors[s])},hovertemplate:'%{customdata}<br>'+names[metric]+': %{y:.3f} '+units[metric]+'<extra></extra>'}],{xaxis:{type:'category',categoryorder:'array',categoryarray:categories,tickangle:-30,title:'Single → dual → triple constellation'},yaxis:{title:names[metric]+(units[metric]?' ['+units[metric]+']':''),rangemode:'tozero'},margin:{l:72,r:18,t:20,b:85},showlegend:false,shapes:[{type:'line',xref:'x',yref:'paper',x0:2.5,x1:2.5,y0:0,y1:1,line:{color:'#6a8798',dash:'dot',width:1}}],annotations:[{xref:'paper',yref:'paper',x:.17,y:1.08,text:'Single constellation',showarrow:false,font:{size:11,color:'#9fb9c8'}},{xref:'paper',yref:'paper',x:.73,y:1.08,text:'Multi-constellation',showarrow:false,font:{size:11,color:'#9fb9c8'}}]}));
  }
  function renderRepeatability(){
    queueChart('mc-repeatability',()=>{
      const selected=seriesConfigurations,maps=selected.map(s=>new Map((seriesData[s]||[]).filter(r=>r.ok).map(r=>[r.epoch_index,r]))),shared=maps.length?[...maps[0].keys()].filter(i=>maps.every(m=>m.has(i))):[];
      const enough=shared.length>=2,rmse=get('mc-repeatability-metric').value==='rmse';
      get('mc-matched-epochs').textContent=`${shared.length} successful epochs shared by all ${selected.length} requested configurations. `+(enough?'Every bar uses exactly these same epochs. ':'At least two shared successful epochs are required; calculate more epochs or review the elevation mask. ')+(rmse?'RMSE uses the approximate header coordinate and does not measure surveyed accuracy.':'Standard deviation measures spread about each configuration\u2019s own mean.');
      const values=maps.map(m=>{if(!enough)return [null,null,null];const rows=shared.map(i=>m.get(i)),mean=[0,1,2].map(j=>rows.reduce((sum,r)=>sum+r.enu_m[j],0)/rows.length);return [0,1,2].map(j=>Math.sqrt(rows.reduce((sum,r)=>sum+(r.enu_m[j]-(rmse?0:mean[j]))**2,0)/rows.length))});
      return plot('mc-repeatability',['East','North','Up'].map((axis,j)=>({type:'bar',name:axis,x:selected.map(s=>[...s].join('+')),customdata:selected.map(label),y:values.map(v=>enough?v[j]:null),marker:{color:['#70dce6','#a9a0ee','#ffc45b'][j]},hovertemplate:'%{customdata}<br>'+axis+': %{y:.3f} m<extra></extra>'})),{barmode:'group',xaxis:{type:'category',tickfont:{size:12},tickangle:-30},yaxis:{tickfont:{size:12},titlefont:{size:13},title:rmse?'Header-relative RMSE [m]':'Population standard deviation [m]',rangemode:'tozero'},legend:{orientation:'h',y:1.12},margin:{l:65,r:15,t:15,b:70},annotations:enough?[]:[{text:'Awaiting shared successful epochs.',xref:'paper',yref:'paper',x:.5,y:.5,showarrow:false}]});
    });
  }

  let mcMap,mcLayers,mcCentered=false,mapGeneration=0,lastMapFit='',mcTileLayer=null,mcBasemap='osm',mcTileFailures=0,mcFallbackTried=false;
  const validGeo=g=>Boolean(g&&Number.isFinite(g.lat_deg)&&Number.isFinite(g.lon_deg)&&Math.abs(g.lat_deg)<=90&&Math.abs(g.lon_deg)<=180);
  const validVector=v=>Array.isArray(v)&&v.length>=3&&v.slice(0,3).every(Number.isFinite);
  function installBasemap(kind='osm'){
    if(!mcMap||!window.L)return;
    if(mcTileLayer){mcMap.removeLayer(mcTileLayer);mcTileLayer=null}
    mcBasemap=kind;mcTileFailures=0;
    const spec=kind==='osm'?['https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap contributors'}]:['https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',{maxZoom:20,maxNativeZoom:19,attribution:'Tiles &copy; Esri'}];
    mcTileLayer=L.tileLayer(spec[0],spec[1]).on('tileerror',()=>{
      mcTileFailures++;
      if(mcTileFailures<4)return;
      if(kind==='osm'&&!mcFallbackTried){mcFallbackTried=true;get('mc-map-note').textContent='OpenStreetMap tiles are unavailable on this connection; trying the alternate Esri basemap. GNSS position overlays remain active.';installBasemap('esri');}
      else{get('mc-map-note').textContent='Basemap tiles are unavailable on this connection. GNSS receiver markers, accuracy circles and numerical coordinates remain available on the map canvas.';if(mcTileLayer){mcMap.removeLayer(mcTileLayer);mcTileLayer=null}}
    }).addTo(mcMap);
  }
  function initAccuracy(){
    get('mc-map-reference').onclick=()=>{const r=meta.receiver_geodetic;if(validGeo(r))mcMap?.setView([r.lat_deg,r.lon_deg],18)};
    get('mc-map-current').onclick=()=>{const r=payload?.configurations.find(x=>x.configuration===get('mc-config').value);if(r?.ok&&validGeo(r.geodetic))mcMap?.setView([r.geodetic.lat_deg,r.geodetic.lon_deg],19)};
    get('mc-map-home').onclick=()=>{if(!mcMap||!mcLayers?.getLayers().length)return;const bounds=mcLayers.getBounds();if(bounds?.isValid?.())mcMap.fitBounds(bounds,{padding:[35,35],maxZoom:20})};
    for(const [id,centered] of [['mc-reference-view',false],['mc-centered-view',true]])get(id).onclick=()=>{mcCentered=centered;for(const [bid,v] of [['mc-reference-view',false],['mc-centered-view',true]]){get(bid).classList.toggle('active',v===mcCentered);get(bid).setAttribute('aria-pressed',String(v===mcCentered))}lastMapFit='';renderAccuracy()};
  }
  function renderAccuracy(){
    const host=get('mc-map');if(!host?.getClientRects().length||get('view-multi').hidden)return;
    const token=++mapGeneration,configuration=get('mc-config').value,ref=meta.receiver_geodetic;
    if(!validGeo(ref)){get('mc-map-note').textContent='The RINEX reference coordinate is invalid, so the geographic map cannot be initialized. Numerical ENU results remain available.';return}
    const rows=(seriesData[configuration]||[]).filter(r=>r.ok&&validGeo(r.geodetic)&&validVector(r.enu_m)&&validVector(r.ecef_m));
    const current=payload?.configurations.find(r=>r.configuration===configuration&&r.ok&&validGeo(r.geodetic)&&validVector(r.enu_m));
    const mean=rows.length?[0,1,2].map(i=>rows.reduce((a,r)=>a+r.enu_m[i],0)/rows.length):[0,0,0];
    const origin=mcCentered?mean:[0,0,0],distances=rows.map(r=>Math.hypot(r.enu_m[0]-origin[0],r.enu_m[1]-origin[1])).filter(Number.isFinite).sort((a,b)=>a-b);
    const sigmaE=rows.length?Math.sqrt(rows.reduce((a,r)=>a+(r.enu_m[0]-origin[0])**2,0)/rows.length):null,sigmaN=rows.length?Math.sqrt(rows.reduce((a,r)=>a+(r.enu_m[1]-origin[1])**2,0)/rows.length):null;
    const rawRadii=rows.length>=2&&distances.length===rows.length?[[distances[Math.ceil(.5*rows.length)-1],'Empirical CEP50','#58dfba','3 5'],[2*Math.sqrt(sigmaE*sigmaE+sigmaN*sigmaN),'2DRMS','#ffbf69',null],[distances[Math.ceil(.95*rows.length)-1],'Empirical R95','#af9aff','8 6']]:[];
    const radii=rawRadii.filter(([r])=>Number.isFinite(r)&&r>=0&&r<2e7);
    get('mc-map-statistics').textContent=label(configuration)+' · '+(mcCentered?'Mean-centred':'Reference-centred')+' · '+rows.length+' valid successful series epochs'+(radii.length?' · '+radii.map(([r,n])=>n+' '+number(r,2)+' m').join(' · '):' · Calculate at least two valid successful epochs for accuracy circles.');
    const plotted=rows.length?rows:current?[current]:[],theta=Array.from({length:181},(_,i)=>i*Math.PI/90);
    queueChart('mc-accuracy-scatter',()=>plot('mc-accuracy-scatter',[{type:'scatter',mode:'markers',name:'Epoch positions',x:plotted.map(r=>r.enu_m[0]-origin[0]),y:plotted.map(r=>r.enu_m[1]-origin[1]),marker:{color:configColors[configuration],size:7}},...radii.map(([r,n,color,dash])=>({type:'scatter',mode:'lines',name:n+' '+number(r,2)+' m',x:theta.map(t=>r*Math.cos(t)),y:theta.map(t=>r*Math.sin(t)),line:{color,dash:dash?(n.includes('CEP')?'dot':'dash'):'solid',width:2}})),{type:'scatter',mode:'markers',name:'Approximate reference',x:[-origin[0]],y:[-origin[1]],marker:{symbol:'cross',color:'#fff',size:12}}],{xaxis:{title:'East [m]'},yaxis:{title:'North [m]',scaleanchor:'x',scaleratio:1},legend:{orientation:'h'},margin:{l:65,r:20,t:15,b:80}}));
    if(!window.L){get('mc-map-note').textContent='GIS library unavailable; the numerical position and scatter are retained.';return}
    if(!mcMap){mcMap=L.map(host,{preferCanvas:true,scrollWheelZoom:false}).setView([ref.lat_deg,ref.lon_deg],16);installBasemap('osm');L.control.scale({imperial:false}).addTo(mcMap);mcLayers=L.featureGroup().addTo(mcMap);const legend=L.control({position:'bottomright'});legend.onAdd=()=>{const node=L.DomUtil.create('div','map-legend');node.innerHTML='<div>● Current / epoch solutions</div><div>✚ Approximate reference</div><div style="color:#58dfba">◯ Empirical CEP50</div><div style="color:#ffbf69">◯ 2DRMS</div><div style="color:#af9aff">◯ Empirical R95</div>';return node};legend.addTo(mcMap)}
    mcLayers.clearLayers();const marker=(g,color,text,radius)=>{if(!validGeo(g))return null;return L.circleMarker([g.lat_deg,g.lon_deg],{color,fillColor:color,fillOpacity:.85,radius,weight:2}).bindPopup(text).addTo(mcLayers)};
    marker(ref,'#ffffff','Approximate RINEX reference',7);
    rows.forEach(r=>{const m=marker(r.geodetic,configColors[configuration],safe(label(configuration))+' · '+safe(r.epoch_gps),3);if(m)m.on('click',()=>{get('epoch').value=r.epoch_index;refresh()})});
    for(const r of payload?.configurations||[])if(r.ok&&validGeo(r.geodetic))marker(r.geodetic,configColors[r.configuration],safe(label(r.configuration))+' · current epoch',r.configuration===configuration?8:5);
    const drawRings=g=>{if(token!==mapGeneration||!host.getClientRects().length||!validGeo(g))return;for(const [radius,n,color,dashArray] of radii)L.circle([g.lat_deg,g.lon_deg],{radius,color,dashArray,weight:3,fillOpacity:.035}).bindPopup(n+': '+number(radius,3)+' m').addTo(mcLayers);mcMap.invalidateSize();const fit=activeKey+':'+configuration+':'+mcCentered+':'+rows.length;if(fit!==lastMapFit){lastMapFit=fit;get('mc-map-home').click()}};
    if(mcCentered&&rows.length){const xyz=[0,1,2].map(i=>rows.reduce((a,r)=>a+r.ecef_m[i],0)/rows.length);if(validVector(xyz))api('/api/spp/coordinates',{x:xyz[0],y:xyz[1],z:xyz[2]}).then(g=>{if(token!==mapGeneration)return;if(validGeo(g)){marker(g,'#ff79b4','Mean receiver position',7);drawRings(g)}else get('mc-map-note').textContent='Mean-position conversion returned an invalid coordinate; epoch markers remain visible.'}).catch(()=>{if(token===mapGeneration)get('mc-map-note').textContent='Mean position conversion unavailable; reference and epoch markers remain visible.'})}else drawRings(ref);
    requestAnimationFrame(()=>{if(host.getClientRects().length)mcMap?.invalidateSize()});
  }
  function exportData(){const data={source:'Bundled RINEX OBS/NAV, 14 September 2026',reference:'Approximate RINEX header ECEF; not surveyed truth',context:context(),experiment:payload,series:seriesData};const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='multi-constellation-experiment.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
  return {mount,show,invalidate,contextChanged,selectPane};
})();
