/* Plotly is optional for the lesson and starts only when a figure approaches the viewport. */
(function(root, factory){
  'use strict';
  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SPPCharts=api.create();
})(typeof window==='object'?window:globalThis,function(defaultRoot){
  'use strict';
  function create(options={}){
    const root=options.root||defaultRoot,doc=options.document||root.document;
    const states=new Map();let libraryPromise=null,frame=0;
    const observer=typeof root.IntersectionObserver==='function'?new root.IntersectionObserver(schedule,{rootMargin:'200px 0px'}):null;
    function near(node){
      if(doc.hidden||node.isConnected===false||!node.getClientRects().length)return false;
      const b=node.getBoundingClientRect();
      return b.width>0&&b.height>0&&b.bottom>=-200&&b.top<=root.innerHeight+200;
    }
    function library(){
      if(root.Plotly)return Promise.resolve(root.Plotly);
      if(libraryPromise)return libraryPromise;
      libraryPromise=new Promise((resolve,reject)=>{
        const script=doc.createElement('script');
        script.src=doc.getElementById('spp-plotly-source')?.dataset.src||'/vendor/plotly.min.js';script.async=true;
        script.onload=()=>{if(root.Plotly)resolve(root.Plotly);else failed()};
        script.onerror=failed;
        function failed(){script.remove();libraryPromise=null;reject(Error('The chart library could not load.'))}
        doc.head.append(script);
      });
      return libraryPromise;
    }
    function schedule(){if(!frame)frame=root.requestAnimationFrame(paint)}
    function placeholder(state,text,retry=false){
      const node=state.node;if(node.data)return;
      node.replaceChildren();const p=doc.createElement('p');p.textContent=text;p.setAttribute('role','status');node.append(p);
      if(retry){const button=doc.createElement('button');button.type='button';button.textContent='Retry figure';button.onclick=()=>{state.error=false;state.dirty=true;schedule()};node.append(button)}
    }
    function bind(state){
      if(!state.node.on)return;
      for(const [event,callback]of state.listeners){state.node.removeAllListeners?.(event);state.node.on(event,callback)}
    }
    async function render(id,state){
      state.busy=true;
      try{
        const Plotly=await library();
        if(states.get(id)!==state||state.node.isConnected===false)return;
        if(!near(state.node))return;
        const version=state.version;state.dirty=false;
        if(!state.node.data)state.node.replaceChildren();
        await Plotly.react(state.node,state.traces,state.layout,state.config);
        if(states.get(id)!==state||state.node.isConnected===false){Plotly.purge(state.node);return}
        bind(state);state.painted=true;state.error=false;
        if(state.version!==version)state.dirty=true;
      }catch(error){
        state.error=true;placeholder(state,'Interactive figure unavailable. Numerical results remain available.',true);
      }finally{
        state.busy=false;
        if(state.dirty&&!state.error&&near(state.node))schedule();
      }
    }
    function paint(){
      frame=0;
      for(const [id,state]of states){
        if(state.node.isConnected===false){observer?.unobserve(state.node);states.delete(id);continue}
        if(state.dirty&&!state.busy&&!state.error&&near(state.node))render(id,state);
      }
    }
    function stateFor(value){
      const node=typeof value==='string'?doc.getElementById(value):value;if(!node)return null;
      let state=states.get(node.id);
      if(!state||state.node!==node){if(state)observer?.unobserve(state.node);state={node,version:0,dirty:false,busy:false,error:false,listeners:new Map()};states.set(node.id,state);observer?.observe(node)}
      return state;
    }
    function draw(value,traces,layout,config){
      const state=stateFor(value);if(!state)return Promise.resolve();
      Object.assign(state,{traces,layout,config,version:state.version+1,dirty:true,error:false});
      if(!state.painted&&!state.busy)placeholder(state,'Interactive figure loads when it comes into view.');
      schedule();return Promise.resolve();
    }
    function on(value,event,callback){const state=stateFor(value);if(!state)return;state.listeners.set(event,callback);bind(state)}
    function restyle(value,patch){
      const state=stateFor(value);if(!state?.traces)return;
      for(const [key,values]of Object.entries(patch))state.traces.forEach((trace,i)=>{trace[key]=Array.isArray(values)?values[i%values.length]:values});
      state.version++;state.dirty=true;schedule();
    }
    function relayout(value,patch){
      const state=stateFor(value);if(!state?.layout)return;
      for(const [key,value]of Object.entries(patch)){const parts=key.split('.');let object=state.layout;for(const part of parts.slice(0,-1))object=object[part]||(object[part]={});object[parts.at(-1)]=value}
      state.version++;state.dirty=true;schedule();
    }
    function purge(container){
      if(!container)return;
      for(const [id,state]of states)if(container===state.node||container.contains(state.node)){observer?.unobserve(state.node);states.delete(id);if(root.Plotly&&(state.node.data||state.busy))root.Plotly.purge(state.node)}
    }
    root.addEventListener('resize',schedule,{passive:true});root.addEventListener('scroll',schedule,{passive:true});
    doc.addEventListener('visibilitychange',schedule);doc.addEventListener('toggle',schedule,true);
    return {draw,on,restyle,relayout,purge,flush:schedule,stats:()=>({requested:Boolean(libraryPromise),queued:[...states.values()].filter(s=>s.dirty).length,painted:[...states.values()].filter(s=>s.painted).length})};
  }
  return {create};
});
