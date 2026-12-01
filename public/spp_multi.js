/* Multi-constellation teaching and experiments. All reported data come from the Python solver. */
window.SPPMulti = (() => {
  'use strict';
  const get=id=>document.getElementById(id);
  const systems={G:'GPS',E:'Galileo',C:'BeiDou'};
  const configs=['G','E','C','GE','GC','EC','GEC'];
  const configColors={G:'#55a8ff',E:'#48d6c7',C:'#ffc45b',GE:'#dc8bff',GC:'#ff8c85',EC:'#9b9fff',GEC:'#8bdbac'};
  const categories=configs.map(s=>[...s].join('+'));
  const label=s=>[...s].map(c=>systems[c]).join(' + ');
  const safe=value=>String(value??'Unavailable').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const formatters=new Map();
  const number=(v,d=3)=>{if(!Number.isFinite(v))return 'Unavailable';if(!formatters.has(d))formatters.set(d,new Intl.NumberFormat('en-US',{maximumFractionDigits:d}));return formatters.get(d).format(v)};
  const charts=SPPMultiRuntime.createChartQueue();
  const queueChart=(id,draw)=>charts.set(id,draw);
  let content,chapter=0,lesson=0,payload=null,seriesData={},generation=0,busy=false,activeKey='';
  let pane='compare';
  let seriesConfigurations=[];
  const context=()=>({epoch:Number(get('epoch').value),mask:Number(get('mask').value),case:Number(get('mc-case').value),weighting:get('mc-weight').value});
  const key=()=>JSON.stringify(context());
  const table=(heads,rows)=>`<div class="table-scroll" tabindex="0" role="region" aria-label="Numerical results; scroll horizontally for additional columns"><table><thead><tr>${heads.map(h=>`<th>${safe(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(x=>`<td>${safe(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  function mount(host){
    host.innerHTML=`<section class="mc-intro"><div class="section-label">Measured RINEX data · shared receiver position · constellation-specific clock states</div><h2>Multi-Constellation Single Point Positioning</h2><p>Extend the same Single Constellation SPP workflow to GPS, Galileo and BeiDou. Follow the mathematics first, then solve the current RINEX epoch and inspect every numerical step from corrected pseudorange to ECEF, ENU, DOP and inter-system bias.</p></section><div class="mc-study-tools"><div class="mc-study-actions"><button type="button" id="mc-open-worked" disabled>Step-by-step calculation</button><button type="button" id="mc-open-lab" disabled>Compare configurations</button></div></div><div id="mc-loading" role="status" aria-live="polite"></div><details class="mc-chapter-directory" open><summary>Lecture chapters</summary><nav id="mc-chapters" class="mc-chapters spp-math-topics" aria-label="Multi-constellation chapters"></nav></details><section id="mc-lesson" class="mc-lesson" hidden></section>
      <section id="mc-lab" class="mc-lab" hidden><div class="section-label">Real RINEX experiment / controlled comparisons</div><h3>Experimental Implementation and Analysis</h3><p class="mc-lab-description">Use the measured RINEX data to compare positioning configurations, follow a complete numerical solution, or analyse changes over time.</p><p id="mc-context"></p><p class="mc-note">The shared epoch and elevation mask above apply here. The correction model and relative weights below are local to this experiment; the GPS SPP workspace retains its own settings.</p><div class="mc-lab-controls"><label>Correction model<select id="mc-case">${[...document.querySelectorAll('#case option')].filter(o=>Number(o.value)<5).map(o=>`<option value="${o.value}" ${o.value==='4'?'selected':''}>${safe(o.textContent)}</option>`).join('')}</select></label><label>Relative observation weights<select id="mc-weight"><option value="equal">Equal weights</option><option value="elevation">Elevation: sin²(El)</option></select></label><button id="mc-run" type="button">Solve seven configurations</button><button id="mc-export" type="button" disabled>Export experiment JSON</button></div><p id="mc-status" role="status" aria-live="polite">Choose an epoch and solve to obtain measured results.</p><div id="mc-results" hidden><div id="mc-config-table"></div><h3>Principal Comparison: Models A, B and C</h3><p>Matched GEC observations and correction settings isolate the common-clock constraint from the ISB model. Reference-relative ENU is not surveyed accuracy.</p><div id="mc-abc"></div><p id="mc-finding" class="mc-note"></p><div class="mc-selection"><label for="mc-config">Inspect a configuration<select id="mc-config">${configs.map(s=>`<option value="${s}" ${s==='GEC'?'selected':''}>${label(s)}</option>`).join('')}</select></label></div><div id="mc-state"></div><div class="mc-charts"><article><h4>Usable Satellite Directions</h4><div id="mc-sky" class="plot"></div></article><article><h4>Position DOP Across Configurations</h4><div id="mc-dop" class="plot"></div></article></div><details><summary>Actual observations and design matrix</summary><div id="mc-observations"></div><div id="mc-exclusions"></div><div id="mc-matrix"></div></details><details><summary>Iterative weighted least-squares updates</summary><div id="mc-iterations"></div></details></div>
      <section class="mc-series"><h3>Epoch-Series Analysis</h3><p>Calculate consecutive epochs for one configuration or all seven. Failed epochs remain gaps. Stop pauses after the current batch of at most 25 epochs.</p><div class="mc-lab-controls"><label>Configurations<select id="mc-series-config">${configs.map(s=>`<option value="${s}" ${s==='GEC'?'selected':''}>${label(s)}</option>`).join('')}<option value="all">All seven configurations</option></select></label><label>Epochs from current selection<input id="mc-epochs" type="number" min="2" max="${meta.epoch_count}" value="100" step="1"></label><button id="mc-series-run" type="button">Calculate series</button><button id="mc-stop" type="button" hidden>Stop calculation</button></div><p id="mc-series-status" role="status"></p><div id="mc-series-results" hidden><div id="mc-statistics"></div><label class="mc-metric-label">Graph topic<select id="mc-series-metric"><option value="dop">Position DOP</option><option value="redundancy">Observations and redundancy</option><option value="enu">ENU repeatability</option><option value="isb">Inter-system biases</option></select></label><div id="mc-series-plot" class="plot"></div><div id="mc-scatter" class="plot" hidden></div></div></section></section>`;
    enhanceLayout(host);
    get('mc-run').onclick=run;get('mc-config').onchange=renderSelected;
    get('mc-series-run').onclick=runSeries;get('mc-stop').onclick=()=>{generation++;setBusy(false);if(Object.values(seriesData).some(rows=>rows.length)){get('mc-series-results').hidden=false;renderSeries()}get('mc-series-status').textContent+=' Stopped; completed batches are retained.';if(get('mc-status').textContent.startsWith('Solving'))get('mc-status').textContent='Stopped; the pending result will be discarded.'};
    get('mc-series-metric').onchange=renderSeries;
    get('mc-series-field').onchange=renderSeries;
    get('mc-comparison-metric').onchange=renderGeometryComparison;
    get('mc-repeatability-metric').onchange=renderRepeatability;
    get('mc-case').onchange=invalidate;get('mc-weight').onchange=invalidate;
    get('mc-export').onclick=exportData;
  }
  function enhanceLayout(host){
    function openExperiment(selectedPane) {
      chapter = 5;
      lesson = 3;
      renderLesson();
      selectPane(selectedPane);
      const target = selectedPane === 'inspect' ? get('mc-pane-inspect') : get('mc-lab');
      target.scrollIntoView({block:'start'});
      if (selectedPane === 'inspect' && !payload && !busy) run();
    }
    get('mc-open-lab').onclick = () => openExperiment('compare');
    get('mc-open-worked').onclick = () => openExperiment('inspect');
    const mobile=document.createElement('label');mobile.className='mc-mobile-chapters';mobile.innerHTML='Chapter <select id="mc-chapter-select" aria-label="Multi-constellation chapter"></select>';get('mc-chapters').before(mobile);
    get('mc-chapter-select').onchange=()=>{chapter=Number(get('mc-chapter-select').value);lesson=0;renderLesson()};
    const lab=get('mc-lab'),toolbar=document.createElement('div');toolbar.className='mc-result-tabs';toolbar.setAttribute('role','tablist');toolbar.setAttribute('aria-label','Experiment workflow');
    toolbar.innerHTML=['compare','inspect','series'].map((id,i)=>`<button type="button" id="mc-tab-${id}" role="tab" data-mc-pane="${id}" aria-controls="mc-pane-${id}" aria-selected="${i===0}" tabindex="${i===0?0:-1}"><span>0${i+1}</span><strong>${['Compare configurations','Step-by-step solution','Analyse a series'][i]}</strong><span class="mc-tab-short">${['Compare','Steps','Series'][i]}</span></button>`).join('');
    const panels={};for(const id of ['compare','inspect','series']){const panel=document.createElement('div');panel.id='mc-pane-'+id;panel.className='mc-result-pane';panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby','mc-tab-'+id);panel.tabIndex=0;panels[id]=panel;lab.append(panel)}
    const controls=get('mc-case').closest('.mc-lab-controls');controls.classList.add('mc-experiment-controls');
    const actions=document.createElement('div');actions.className='mc-primary-actions';actions.append(get('mc-run'),get('mc-export'),get('mc-stop'));controls.append(actions);get('mc-run').textContent='Solve current epoch';
    get('mc-status').after(toolbar);
    const setup=document.createElement('section');setup.className='mc-setup';setup.innerHTML='<div class="mc-block-heading"><span class="mc-stage-number">01</span><div><h4>Configure the experiment</h4><p>Set the observation epoch and elevation mask in the shared controls above, then select correction and weighting models here.</p></div></div>';
    get('mc-context').before(setup);setup.append(get('mc-context'),controls,get('mc-status'));
    const resultsHeading=document.createElement('div');resultsHeading.className='mc-block-heading';resultsHeading.innerHTML='<span class="mc-stage-number">02</span><div><h4>Explore the results</h4><p>Choose one analysis workspace. Your current experiment settings remain shared.</p></div>';toolbar.before(resultsHeading);
    const tabDescriptions={compare:'Compare availability, geometry and clock models for the seven configurations.',inspect:'Select a configuration and trace the actual calculations, from observations to position and clock estimates.',series:'Evaluate repeatability, geometry, redundancy and biases over consecutive epochs.'};
    for(const [id,description] of Object.entries(tabDescriptions)){const hint=document.createElement('p');hint.className='mc-pane-description';hint.textContent=description;panels[id].prepend(hint)}
    const scope=lab.querySelector(':scope > .mc-note'),help=document.createElement('details');help.className='mc-settings-help';help.innerHTML='<summary>Shared settings and model scope</summary>';scope.before(help);help.append(scope);
    panels.compare.append(get('mc-results'));
    const empty=document.createElement('div');empty.id='mc-compare-empty';empty.className='mc-empty';empty.innerHTML='<strong>Compare seven positioning configurations</strong><p>Solve the current epoch to compare availability, geometry and the common-clock versus ISB models.</p><button type="button" id="mc-start">Solve current epoch</button>';panels.compare.append(empty);get('mc-start').onclick=()=>get('mc-run').click();
    const metrics=document.createElement('div');metrics.id='mc-compare-metrics';metrics.className='mc-summary-metrics';get('mc-config-table').before(metrics);
    const tableHint=document.createElement('p');tableHint.className='mc-table-hint';tableHint.textContent='Swipe the table to see rank, DOP and residuals.';get('mc-config-table').after(tableHint);
    const models=document.createElement('div');models.id='mc-model-cards';models.className='mc-model-cards';get('mc-abc').before(models);
    const fullABC=document.createElement('details');fullABC.className='mc-disclosure';fullABC.innerHTML='<summary>Full Model A / B / C numerical comparison</summary>';get('mc-abc').before(fullABC);fullABC.append(get('mc-abc'));
    const inspectContent=document.createElement('div');inspectContent.id='mc-inspect-content';inspectContent.hidden=true;inspectContent.innerHTML='<p id="mc-inspect-status" class="mc-series-summary" role="status"></p>';
    panels.inspect.append(host.querySelector('.mc-selection'));
    const inspectEmpty=document.createElement('p');inspectEmpty.id='mc-inspect-empty';inspectEmpty.className='mc-empty';inspectEmpty.textContent='Solve the current epoch first, then choose a configuration to inspect its state, satellite geometry and design matrix.';panels.inspect.append(inspectEmpty,inspectContent);
    const stateDetails=document.createElement('details');stateDetails.className='mc-disclosure';stateDetails.innerHTML='<summary>Complete estimated position and clock state</summary>';stateDetails.append(get('mc-state'));
    const chartGrid=host.querySelector('.mc-charts');chartGrid.classList.add('mc-inspect-charts');
    const dop=get('mc-dop').closest('article'),comparisons=document.createElement('section');comparisons.className='mc-comparisons';
    comparisons.innerHTML='<h3>Single- and Multi-Constellation Comparison</h3><p>GPS, Galileo and BeiDou are evaluated separately, in pairs and together at the same epoch. The first three groups are single-constellation solutions; the remaining four combine constellations with estimated inter-system biases.</p><div class="mc-charts mc-comparison-charts"><article><h4>Satellite Availability</h4><p class="mc-small-note">Observed satellites and observations accepted by the positioning model.</p><div id="mc-availability" class="plot" role="img" aria-label="Observed and usable satellite counts for seven configurations"></div></article></div>';
    dop.querySelector('h4').textContent='Geometry and Model Fit';
    const selector=document.createElement('label');selector.className='mc-metric-label';selector.innerHTML='Comparison indicator<select id="mc-comparison-metric"><option value="dop">Position, horizontal and vertical DOP</option><option value="residual">Residual RMS</option><option value="redundancy">Observation redundancy</option></select>';get('mc-dop').before(selector);comparisons.querySelector('.mc-charts').append(dop);
    const interpretation=document.createElement('p');interpretation.id='mc-comparison-note';interpretation.className='mc-small-note';dop.append(interpretation);metrics.after(comparisons);
    const comparisonKey=document.createElement('p');comparisonKey.className='mc-small-note';comparisonKey.textContent='G = GPS; E = Galileo; C = BeiDou. A plus sign denotes a combined solution. Hover over a bar for its value; select a legend entry to hide or show a series.';comparisons.append(comparisonKey);
    const availabilityNote=document.createElement('p');availabilityNote.className='mc-small-note';availabilityNote.textContent='Usable observations pass the current mask and model validation. A larger count alone does not establish a more accurate position.';get('mc-availability').after(availabilityNote);
    const numerical=document.createElement('details');numerical.className='mc-disclosure';numerical.innerHTML='<summary>Full numerical comparison and solution status</summary>';get('mc-config-table').before(numerical);numerical.append(get('mc-config-table'),tableHint);
    const next=document.createElement('div');next.className='mc-next-actions';next.innerHTML='<div><strong>Continue your analysis</strong><p>Inspect the numerical solution or compare multiple observation epochs.</p></div><button type="button" data-next="inspect">View worked solution</button><button type="button" data-next="series">Analyse epoch series</button>';get('mc-results').append(next);next.querySelectorAll('button').forEach(b=>b.onclick=()=>{selectPane(b.dataset.next);toolbar.scrollIntoView({block:'start'})});
    const isbs=document.createElement('article');isbs.innerHTML='<h4>Effective Inter-System Biases</h4><div id="mc-isb-summary"></div><p class="mc-small-note">Clock differences include receiver code-delay differences and remaining time-system offsets. They are not independently calibrated time-transfer measurements.</p>';chartGrid.append(isbs);
    const worked = document.createElement('section');
    worked.id = 'mc-worked';
    inspectContent.append(worked, chartGrid, stateDetails);
    for(const id of ['mc-observations','mc-iterations'])inspectContent.append(get(id).closest('details'));
    const series=lab.querySelector('.mc-series');panels.series.append(series);series.querySelector('.mc-lab-controls').classList.add('mc-series-controls');
    get('mc-series-config').value='all';
    const statistics=document.createElement('details');statistics.className='mc-disclosure';statistics.innerHTML='<summary>Full numerical statistics and reference-relative RMSE</summary>';get('mc-statistics').before(statistics);statistics.append(get('mc-statistics'));get('mc-series-results').append(statistics);
    const seriesSummary=document.createElement('div');seriesSummary.id='mc-series-summary';seriesSummary.className='mc-series-summary';get('mc-series-results').prepend(seriesSummary);
    const reminder=document.createElement('p');reminder.className='mc-small-note';reminder.textContent='ENU values use the approximate RINEX header reference. Precision describes spread about the mean; absolute positioning accuracy requires a surveyed reference.';seriesSummary.after(reminder);
    const field=document.createElement('label');field.className='mc-metric-label';field.innerHTML='Series indicator<select id="mc-series-field"></select>';get('mc-series-metric').closest('label').after(field);
    const graphControls=document.createElement('div');graphControls.className='mc-graph-controls';get('mc-series-metric').closest('label').before(graphControls);graphControls.append(get('mc-series-metric').closest('label'),field);
    const seriesKey=document.createElement('p');seriesKey.className='mc-small-note';seriesKey.textContent='G = GPS; E = Galileo; C = BeiDou. Configuration colours stay consistent across the series graphs. Select one indicator for a clear comparison, or all indicators for a detailed view.';get('mc-series-plot').before(seriesKey);
    const repeatability=document.createElement('article');repeatability.className='mc-repeatability';repeatability.innerHTML='<h4>Position Repeatability Across Configurations</h4><label class="mc-metric-label">Summary indicator<select id="mc-repeatability-metric"><option value="sd">Spread about the mean (population standard deviation)</option><option value="rmse">RMSE relative to the approximate header coordinate</option></select></label><p id="mc-matched-epochs" class="mc-small-note"></p><div id="mc-repeatability" class="plot" role="img" aria-label="Matched-epoch position comparison across constellations"></div>';get('mc-scatter').after(repeatability);
    host.querySelectorAll('.mc-charts article, .mc-repeatability').forEach(card => card.classList.add('figure-panel'));
    toolbar.querySelectorAll('button').forEach((button,i,buttons)=>{
      button.onclick=()=>selectPane(button.dataset.mcPane);
      button.onkeydown=event=>{let next;if(event.key==='ArrowRight')next=(i+1)%3;else if(event.key==='ArrowLeft')next=(i+2)%3;else if(event.key==='Home')next=0;else if(event.key==='End')next=2;else return;event.preventDefault();selectPane(buttons[next].dataset.mcPane);buttons[next].focus()};
    });
    host.addEventListener('toggle',()=>{charts.flush();window.SPPStudio?.resize()},true);
    selectPane('compare');
  }
  function selectPane(value){
    pane=value;for(const id of ['compare','inspect','series']){const active=id===pane;get('mc-pane-'+id).hidden=!active;get('mc-tab-'+id).setAttribute('aria-selected',String(active));get('mc-tab-'+id).tabIndex=active?0:-1}
    if (pane === 'inspect') renderWorkedSolution();
    charts.flush();window.SPPStudio?.resize();
  }
  async function show(){
    if (!content) {
      const status = get('mc-loading');
      status.textContent = 'Loading multi-constellation positioning mathematics…';
      try {
        const [lessons] = await Promise.all([
          fetch(get('spp-multi-content').dataset.src).then(response => {
            if (!response.ok) throw Error('The positioning lessons could not be loaded.');
            return response.json();
          }),
          window.SPPMath.ready().catch(() => {})
        ]);
        content = lessons;
        status.textContent = '';
      } catch (error) {
        status.textContent = error.message;
        return;
      }
    }
    renderLesson();
    invalidate();
  }
  function renderLesson(){
    get('mc-open-lab').disabled=false;
    get('mc-open-worked').disabled=false;
    const c=content[chapter],l=c.lessons[lesson],offset=content.slice(0,chapter).reduce((n,s)=>n+s.lessons.length,0);
    if(!get('mc-chapters').children.length){
      get('mc-chapters').innerHTML=content.map((s,i)=>`<button class="side-sub" type="button" data-mc-chapter="${i}"><span>${String(i+1).padStart(2,'0')}</span>${safe(s.title)}</button>`).join('');
      get('mc-chapters').querySelectorAll('button').forEach(b=>b.onclick=()=>{chapter=Number(b.dataset.mcChapter);lesson=0;renderLesson()});
      get('mc-chapter-select').innerHTML=content.map((s,i)=>`<option value="${i}">${i+1}. ${safe(s.title)}</option>`).join('');
    }
    get('mc-chapters').querySelectorAll('button').forEach(b=>{const active=Number(b.dataset.mcChapter)===chapter;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active))});
    get('mc-chapter-select').value=String(chapter);
    get('mc-lesson').hidden=false;
    get('mc-lesson').innerHTML=`<div class="mc-lesson-top"><span class="section-label">Chapter ${chapter+1} of ${content.length} · Topic ${offset+lesson+1} of ${content.reduce((n,c)=>n+c.lessons.length,0)}</span><div class="mc-topic-actions"><button id="mc-prev" type="button" ${chapter===0&&lesson===0?'disabled':''}>Previous</button><select id="mc-topic" aria-label="Topic within this chapter">${c.lessons.map((s,i)=>`<option value="${i}" ${i===lesson?'selected':''}>${String(offset+i+1).padStart(2,'0')} · ${safe(s.title)}</option>`).join('')}</select><button id="mc-next" type="button" ${chapter===6&&lesson===c.lessons.length-1?'disabled':''}>Next</button></div></div><progress class="mc-reading-progress" max="38" value="${offset+lesson+1}" aria-label="Current topic in lecture"></progress><h3>${safe(l.title)}</h3><p class="mc-objective">${safe(c.objective)}</p><div class="mc-definition"><strong>Definition</strong><p>${safe(l.definition)}</p></div><div class="formula-board mc-lecture-equation"><h4>Mathematical model</h4><div class="equation">${window.SPPMath.render(l.formula_tex)}</div></div>${window.SPPMath.terms(l.terms)}<p>${safe(l.explanation)}</p><details class="mc-source-disclosure"><summary>Textbook reference and equation convention</summary><p class="mc-source">Theoretical reference: ${safe(c.source)}. Equations are adapted to metre-valued clock parameters used in this laboratory.</p></details>`;
    get('mc-topic').onchange=()=>{lesson=Number(get('mc-topic').value);renderLesson();get('mc-topic').focus({preventScroll:true})};
    get('mc-prev').onclick=()=>{if(lesson)lesson--;else{chapter--;lesson=content[chapter].lessons.length-1}renderLesson();get(get('mc-prev').disabled?'mc-next':'mc-prev').focus({preventScroll:true})};
    get('mc-next').onclick=()=>{if(lesson<c.lessons.length-1)lesson++;else{chapter++;lesson=0}renderLesson();get(get('mc-next').disabled?'mc-prev':'mc-next').focus({preventScroll:true})};
    get('mc-lab').hidden=chapter!==5;
    if(chapter===5){const action=document.createElement('button');action.type='button';action.className='mc-topic-lab-link';action.textContent='Open related experiment ↓';action.onclick=()=>{selectPane(lesson===2||lesson===4?'inspect':lesson>=5&&lesson<=8?'series':'compare');get('mc-lab').scrollIntoView({block:'start'})};get('mc-lesson').append(action)}
    window.SPPStudio?.resize();
  }
  function invalidate(){
    if(!get('mc-case'))return;
    const next=key(),index=Number(get('epoch').value),timestamp=(meta.epochs?.[index]||'').replace('T',' ');get('mc-context').textContent=`Epoch ${index+1} of ${meta.epoch_count} / ${timestamp} GPS / ${get('mask').value}\u00b0 elevation mask`;
    if(activeKey&&activeKey!==next){generation++;charts.clear();payload=null;seriesData={};get('mc-results').hidden=true;get('mc-compare-empty').hidden=false;get('mc-inspect-content').hidden=true;get('mc-inspect-empty').hidden=false;get('mc-series-results').hidden=true;get('mc-status').textContent='Settings changed. Recalculate to use the current epoch, mask, corrections and weights.';setBusy(false);get('mc-export').disabled=true}
    activeKey=next;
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
    renderGeometryComparison();renderSelected();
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
    const token=++generation,chosen=get('mc-series-config').value==='all'?configs:[get('mc-series-config').value],stop=Math.min(meta.epoch_count,params.epoch+length);seriesData={};seriesConfigurations=[...chosen];get('mc-series-results').hidden=true;setBusy(true);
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
    renderRepeatability();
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

  function exportData(){const data={source:'Bundled RINEX OBS/NAV, 14 September 2026',reference:'Approximate RINEX header ECEF; not surveyed truth',context:context(),experiment:payload,series:seriesData};const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='multi-constellation-experiment.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
  return {mount,show,invalidate};
})();
