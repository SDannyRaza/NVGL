'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const context={module:{exports:{}}};
vm.runInNewContext(fs.readFileSync(require('node:path').join(__dirname,'public/spp_charts.js'),'utf8'),context);
function setup(){
 const frames=new Map(),scripts=[],calls=[],nodes=new Map(),listeners=new Map();let serial=0,observer;
 class Node{
  constructor(tag='div'){this.tag=tag;this.children=[];this.isConnected=true;this.top=10;this.shown=true;this.events=new Map()}
  replaceChildren(){this.children=[]}append(child){this.children.push(child)}setAttribute(){}remove(){this.isConnected=false}
  getClientRects(){return this.shown?[1]:[]}getBoundingClientRect(){return {width:700,height:320,top:this.top,bottom:this.top+320}}
 }
 const doc={hidden:false,getElementById:id=>id==='spp-plotly-source'?{dataset:{src:'/vendor/plotly.min.js?v=hash'}}:nodes.get(id),createElement:tag=>new Node(tag),head:{append:script=>scripts.push(script)},addEventListener:(key,fn)=>listeners.set(key,fn)};
 const root={document:doc,innerHeight:800,requestAnimationFrame:fn=>{frames.set(++serial,fn);return serial},addEventListener:(key,fn)=>listeners.set(key,fn),IntersectionObserver:class{constructor(fn){observer=fn}observe(){}unobserve(){}}};
 const api=context.module.exports.create({root,document:doc});
 const node=id=>{const n=new Node();n.id=id;nodes.set(id,n);return n};
 async function flush(){const pending=[...frames.values()];frames.clear();pending.forEach(fn=>fn());for(let i=0;i<6;i++)await Promise.resolve()}
 function ready(react){root.Plotly={react:react||(async(n,traces,layout)=>{calls.push({id:n.id,traces:JSON.parse(JSON.stringify(traces)),layout:JSON.parse(JSON.stringify(layout))});n.data=traces;n.on=(event,cb)=>n.events.set(event,cb);n.removeAllListeners=event=>n.events.delete(event)}),purge:n=>{delete n.data;calls.push({purge:n.id})}};scripts.at(-1).onload()}
 return {root,doc,api,node,flush,ready,scripts,calls,frames,observer:()=>observer([]),listeners};
}
test('SPP lessons and hidden charts start without downloading Plotly',async()=>{
 const e=setup(),a=e.node('a'),b=e.node('b');a.shown=false;b.top=1600;
 e.api.draw(a,[{y:[1]}],{},{});e.api.draw(b,[{y:[2]}],{},{});await e.flush();assert.equal(e.scripts.length,0);assert.equal(e.calls.length,0);
 b.top=700;e.observer();await e.flush();assert.equal(e.scripts.length,1);assert.equal(e.scripts[0].src,'/vendor/plotly.min.js?v=hash');
 e.ready();await e.flush();assert.equal(e.calls.length,1);assert.equal(e.calls[0].id,'b');
});
test('one pending download paints latest data, focus changes and click callbacks',async()=>{
 const e=setup(),n=e.node('a');let clicked=0;
 e.api.draw(n,[{y:[1,2]}],{yaxis:{}},{});e.api.on(n,'plotly_click',()=>clicked++);await e.flush();
 e.api.draw(n,[{y:[3,4]}],{yaxis:{}},{});e.api.restyle(n,{y:[[null,4]]});e.api.relayout(n,{'yaxis.autorange':true});await e.flush();
 assert.equal(e.scripts.length,1);e.ready();await e.flush();assert.equal(e.calls.length,1);assert.deepEqual(e.calls[0].traces,[{y:[null,4]}]);assert.equal(e.calls[0].layout.yaxis.autorange,true);
 n.events.get('plotly_click')();assert.equal(clicked,1);
});
test('a purged or replaced chart is never painted after the download finishes',async()=>{
 const e=setup(),n=e.node('old');e.api.draw(n,[{y:[1]}],{},{});await e.flush();e.api.purge({contains:x=>x===n});n.isConnected=false;e.ready();await e.flush();assert.equal(e.calls.filter(x=>x.traces).length,0);
});
test('library failure leaves results usable and a figure can retry',async()=>{
 const e=setup(),n=e.node('a');e.api.draw(n,[{y:[1]}],{},{});await e.flush();e.scripts[0].onerror();await e.flush();
 assert.equal(n.children.at(-1).textContent,'Retry figure');n.children.at(-1).onclick();await e.flush();assert.equal(e.scripts.length,2);e.ready();await e.flush();assert.equal(e.calls.length,1);
});
test('background tabs defer figures, and slow chart renders serialize latest updates',async()=>{
 const e=setup(),n=e.node('a');e.doc.hidden=true;e.api.draw(n,[{y:[1]}],{},{});await e.flush();assert.equal(e.scripts.length,0);
 e.doc.hidden=false;e.listeners.get('visibilitychange')();await e.flush();let done;
 e.ready(async(node,traces)=>{e.calls.push(traces[0].y[0]);await new Promise(resolve=>{done=resolve})});await e.flush();
 e.api.draw(n,[{y:[2]}],{},{});e.api.draw(n,[{y:[3]}],{},{});await e.flush();assert.deepEqual(e.calls,[1]);done();await e.flush();await e.flush();assert.deepEqual(e.calls,[1,3]);done();await e.flush();
});
test('SPP pages preserve an identical nonblocking chart source and listener helpers',()=>{
 const html=fs.readFileSync('public/spp.html','utf8');assert.equal(html,fs.readFileSync('public/spp/index.html','utf8'));
 assert.match(html,/id="spp-plotly-source" data-src="\/vendor\/plotly\.min\.js"/);assert.doesNotMatch(html,/<script[^>]*src="\/vendor\/plotly\.min\.js"/);
 assert.match(fs.readFileSync('public/spp.js','utf8'),/SPPCharts\.on\('scatter', 'plotly_click'/);
});
test('hidden correction experiments perform no solves and a visible selection starts only once',()=>{
 const nodes=new Map();let shown=false,calls=0;
 for(const id of ['case','error-summary-page','summary-status','summary-cards','summary-impact','summary-size'])nodes.set(id,{value:'4',getClientRects:()=>shown?[1]:[]});
 const c={window:{},$:id=>nodes.get(id),revision:1,solution:{ok:true},query:()=>({epoch:0,mask:10,case:4,mode:'gps'}),purgePlots(){},api(){calls++;return new Promise(()=>{})}};
 vm.runInNewContext(fs.readFileSync('public/spp_switches.js','utf8'),c);
 c.window.CorrectionLab.update();assert.equal(calls,0);
 shown=true;c.window.CorrectionLab.update();assert.equal(calls,7);
 c.window.CorrectionLab.update();assert.equal(calls,7);
 c.window.CorrectionLab.invalidate();c.window.CorrectionLab.update();assert.equal(calls,14);
});
