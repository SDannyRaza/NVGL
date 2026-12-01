'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const data=JSON.parse(fs.readFileSync('public/data/spp_bootstrap.json','utf8'));
function environment(fetcher){
  const requests=[],posts=[],timers=[],idle=[];let workers=0;
  const source={dataset:{src:'/data/spp_bootstrap.json?v=release'}};
  const window={document:{getElementById:id=>id==='spp-bootstrap-source'?source:id==='rinex-loader'?{hidden:false}:null},
    fetch:async(...args)=>{requests.push(args);return fetcher(...args)},
    setTimeout:fn=>timers.push(fn),requestIdleCallback:fn=>idle.push(fn),
    dispatchEvent(){}};
  class Worker{constructor(){workers++}postMessage(request){posts.push(request);queueMicrotask(()=>this.onmessage({data:{id:request.id,kind:'response',status:200,data:{live:true}}}))}}
  const context=vm.createContext({window,document:window.document,location:{href:'https://lab.test/spp/',origin:'https://lab.test'},Worker,
    URL,URLSearchParams,Response,CustomEvent:class{},queueMicrotask,Promise,Map,Set});
  vm.runInContext(fs.readFileSync('public/spp_bootstrap.js','utf8'),context);
  vm.runInContext(fs.readFileSync('public/api_browser.js','utf8'),context);
  return {window,requests,posts,timers,idle,workers:()=>workers};
}
test('SPP metadata and all five genuine first-epoch cases work without starting a worker',async()=>{
  const env=environment(async()=>new Response(JSON.stringify(data)));
  const metadata=await (await env.window.fetch('/api/spp/meta')).json();
  assert.deepEqual(metadata,data.metadata);
  for(let i=0;i<5;i++){
    const r=await env.window.fetch('/api/spp/epoch?epoch=0&mode=gps&mask=10&case='+i);
    assert.deepEqual(await r.json(),data.cases[i]);
  }
  assert.equal(env.requests.length,1);assert.equal(env.workers(),0);
  env.window.SPP_BOOTSTRAP.ready();assert.equal(env.workers(),0);
  env.timers[0]();assert.equal(env.workers(),0);
  await env.idle[0]();assert.equal(env.workers(),1);assert.equal(env.posts[0].background,true);
});
test('changed epoch, mask, constellation, independent switches and series always use the live solver',async()=>{
  const env=environment(async()=>new Response(JSON.stringify(data)));
  for(const query of ['epoch=1','mask=15','mode=multi','case=101','epoch=0&corrections=custom']){
    assert.equal((await (await env.window.fetch('/api/spp/epoch?'+query)).json()).live,true);
  }
  assert.equal((await (await env.window.fetch('/api/spp/multi-experiment?epoch=0')).json()).live,true);
  assert.equal(env.requests.length,0);assert.equal(env.posts.length,6);
});
test('missing, malformed and incompatible startup data fall back to the scientific engine',async()=>{
  for(const payload of [null,{...data,schema:99},{...data,cases:[]},{...data,context:{epoch:1,mode:'gps',mask:10}}]){
    const env=environment(async()=>payload===null?new Response('',{status:404}):new Response(JSON.stringify(payload)));
    assert.equal((await (await env.window.fetch('/api/spp/meta')).json()).live,true);
    assert.equal(env.workers(),1);
  }
});
