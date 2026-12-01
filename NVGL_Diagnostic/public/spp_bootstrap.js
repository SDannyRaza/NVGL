/* The initial measured example must not wait for a WebAssembly download. */
(function(root){
  'use strict';
  let pending, exampleUsed=false, scheduled=false;
  const allowed=new Set(['epoch','mode','case','mask']);
  function supported(request){
    if(request.method!=='GET')return false;
    const query=request.query||{};
    if(request.route==='/api/spp/meta')return Object.keys(query).length===0;
    return request.route==='/api/spp/epoch' && Object.keys(query).every(k=>allowed.has(k)) &&
      Number(query.epoch??0)===0 && (query.mode??'gps')==='gps' && Number(query.mask??10)===10 &&
      Number.isInteger(Number(query.case??0)) && Number(query.case??0)>=0 && Number(query.case??0)<5;
  }
  async function fetchInitial(nativeFetch,request){
    if(!supported(request))return null;
    if(!pending){
      const source=root.document.getElementById('spp-bootstrap-source');
      if(!source)return null;
      pending=(async()=>{
        const response=await nativeFetch(source.dataset.src);
        if(!response.ok)throw Error('Initial measured example unavailable');
        const data=await response.json();
        if(data.schema!==1 || data.context?.epoch!==0 || data.context?.mode!=='gps' || data.context?.mask!==10 ||
          !Array.isArray(data.metadata?.epochs) || data.metadata.epochs.length!==data.metadata.epoch_count ||
          !Array.isArray(data.cases) || data.cases.length!==5 ||
          !data.cases.every(r=>r.ok && r.epoch_index===0 && r.systems?.length===1 && r.systems[0]==='G'))
          throw Error('Invalid initial measured example');
        return data;
      })();
    }
    try{
      const data=await pending;
      if(request.route==='/api/spp/meta')return {status:200,data:data.metadata};
      exampleUsed=true;
      return {status:200,data:data.cases[Number(request.query?.case??0)]};
    }catch(error){pending=null;return null;}
  }
  function ready(){
    if(!exampleUsed || scheduled)return;
    scheduled=true;
    const status=root.document.getElementById('status');
    if(status && !root.document.getElementById('spp-startup-note')){
      const note=root.document.createElement('p');note.id='spp-startup-note';note.className='plot-note';
      note.textContent='The initial example is precomputed from the bundled RINEX observations. Changing the epoch or model runs a new calculation.';
      status.after(note);
    }
    // Let the first example paint before downloading the live scientific engine.
    root.setTimeout(()=>{
      const start=()=>root.GNSS_BROWSER?.warmupSpp?.();
      if(root.requestIdleCallback)root.requestIdleCallback(start,{timeout:2000});else start();
    },1000);
  }
  root.SPP_BOOTSTRAP={fetchInitial,ready};
})(window);
