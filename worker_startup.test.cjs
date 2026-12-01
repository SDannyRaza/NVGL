'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const test=require('node:test');
const source=fs.readFileSync('public/browser_worker.js','utf8');
const baseManifest={groups:{base:['/py/base.py'],science:['/py/orbit.py','/py/geometry.py','/py/signal.py','/py/science-cache.pkl.gz'],spp:['/py/spp/one.py','/py/spp/two.py'],rinex:['/data/obs','/data/nav']},versions:{'/py/orbit.py':'orbit-hash'}};
const turn=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no});return {promise,resolve,reject}};
async function until(predicate){for(let i=0;i<100&&!predicate();i++)await turn();assert.ok(predicate(),'expected worker state did not arrive')}
function worker({runtime,fetchAsset,loadPackage}={}){
 const messages=[],requests=[],writes=[],packages=[];
 const py={FS:{mkdirTree(){},writeFile:(...args)=>writes.push(args)},runPython(){},runPythonAsync:async()=>{},globals:{get:()=>()=>JSON.stringify({status:200,data:{ok:true}})},loadPackage:async name=>{packages.push(name);if(loadPackage)await loadPackage(name)}};
 const ctx={self:{postMessage:m=>messages.push(m)},importScripts(){},loadPyodide:()=>runtime?runtime.promise:Promise.resolve(py),fetch:async url=>{requests.push(url);if(url==='/python-assets.json')return {ok:true,json:async()=>baseManifest};return fetchAsset?fetchAsset(url):{ok:true,arrayBuffer:async()=>new ArrayBuffer(0)}},console};
 vm.runInNewContext(source,ctx);
 function send(id,route){ctx.self.onmessage({data:{id,method:'GET',route}})}
 async function result(id){await until(()=>messages.some(m=>m.id===id));return messages.find(m=>m.id===id)}
 return {send,result,py,messages,requests,writes,packages};
}

test('SPP module transfers overlap WebAssembly startup with at most four active asset requests',async()=>{
 const runtime=deferred(),bodies=[];let active=0,maxActive=0;
 const w=worker({runtime,fetchAsset:async()=>{active++;maxActive=Math.max(maxActive,active);const body=deferred();bodies.push(body);return {ok:true,arrayBuffer:async()=>{await body.promise;active--;return new ArrayBuffer(0)}}}});
 w.send(1,'/api/spp/meta');await until(()=>bodies.length===4);
 assert.equal(w.writes.length,0,'filesystem must not be accessed before runtime readiness');
 assert.ok(w.requests.includes('/py/orbit.py?v=orbit-hash'),'prefetch preserves manifest versions');
 assert.deepEqual(w.packages,[]);
 runtime.resolve(w.py);
 let released=0;
 while(!w.messages.some(m=>m.id===1)){
  while(released<bodies.length)bodies[released++].resolve();
  await turn();
 }
 assert.equal((await w.result(1)).status,200);assert.equal(maxActive,4);
 assert.equal(w.writes.length,7);assert.deepEqual(w.packages,['numpy']);
 assert.ok(!w.requests.some(url=>url.startsWith('/data/')));
});

test('NumPy loads concurrently with module installation and is reused on the next SPP request',async()=>{
 const heldAsset=deferred(),heldPackage=deferred();
 const w=worker({fetchAsset:async url=>({ok:true,arrayBuffer:async()=>{if(url.includes('science-cache'))await heldAsset.promise;return new ArrayBuffer(0)}}),loadPackage:()=>heldPackage.promise});
 w.send(1,'/api/spp/epoch');await until(()=>w.packages.length===1);
 assert.ok(!w.messages.some(m=>m.id===1));
 assert.ok(!w.writes.some(([path])=>path.includes('science-cache')));
 heldAsset.resolve();heldPackage.resolve();assert.equal((await w.result(1)).status,200);
 const count=w.requests.length;w.send(2,'/api/spp/epoch');assert.equal((await w.result(2)).status,200);
 assert.equal(w.requests.length,count);assert.deepEqual(w.packages,['numpy']);
});

test('failed prefetched assets retry without marking an incomplete group installed',async()=>{
 let cacheAttempts=0;
 const w=worker({fetchAsset:async url=>{const cache=url.includes('science-cache');if(cache)cacheAttempts++;return {ok:!cache||cacheAttempts>1,arrayBuffer:async()=>new ArrayBuffer(0)}}});
 w.send(1,'/api/signals/meta');assert.equal((await w.result(1)).kind,'failure');
 w.send(2,'/api/signals/meta');assert.equal((await w.result(2)).status,200);
 assert.equal(cacheAttempts,2);assert.deepEqual(w.packages,[]);
});

test('failed NumPy loading retries and RINEX-only startup never prefetches science or SPP',async()=>{
 let packageAttempts=0;
 const w=worker({loadPackage:async()=>{if(++packageAttempts===1)throw Error('temporary package error')}});
 w.send(1,'/api/spp/epoch');assert.equal((await w.result(1)).kind,'failure');
 w.send(2,'/api/spp/epoch');assert.equal((await w.result(2)).status,200);assert.equal(packageAttempts,2);
 const r=worker();r.send(3,'/api/view');assert.equal((await r.result(3)).status,200);
 assert.deepEqual(r.packages,[]);assert.ok(!r.requests.some(url=>url.includes('/spp/')||url.includes('science-cache')));
});
