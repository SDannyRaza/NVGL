'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const context = {module: {exports: {}}};
vm.runInNewContext(fs.readFileSync(require('node:path').join(__dirname, 'public/spp_multi_runtime.js'), 'utf8'), context);
const {createChartQueue} = context.module.exports;

function environment(useObserver = true) {
  const frames = new Map(), listeners = new Map(), docListeners = new Map(), nodes = new Map();
  let serial = 0, observer;
  const root = {innerWidth: 1000, innerHeight: 800,
    requestAnimationFrame: callback => {frames.set(++serial, callback); return serial;},
    cancelAnimationFrame: id => frames.delete(id),
    addEventListener: (name, callback) => listeners.set(name, callback),
    removeEventListener: name => listeners.delete(name)};
  if (useObserver) root.IntersectionObserver = class {
    constructor(callback, options) {this.callback = callback; this.options = options; this.nodes = new Set(); observer = this;}
    observe(node) {this.nodes.add(node);}
    unobserve(node) {this.nodes.delete(node);}
    disconnect() {this.nodes.clear();}
  };
  const document = {hidden: false, getElementById: id => nodes.get(id),
    addEventListener: (name, callback) => docListeners.set(name, callback),
    removeEventListener: name => docListeners.delete(name)};
  function node(id, top = 10) {
    const value = {isConnected: true, shown: true, top,
      getClientRects() {return this.shown ? [1] : [];},
      getBoundingClientRect() {return {width: 500, height: 300, top: this.top, bottom: this.top + 300, left: 0, right: 500};}};
    nodes.set(id, value); return value;
  }
  async function tick() {
    const current = [...frames.values()]; frames.clear(); current.forEach(callback => callback());
    await Promise.resolve(); await Promise.resolve();
  }
  return {root, document, frames, listeners, docListeners, node, tick, observer: () => observer};
}

test('multi-constellation charts defer hidden and offscreen figures and coalesce the latest update', async () => {
  const env = environment(), queue = createChartQueue(env), calls = [];
  const hidden = env.node('hidden'); hidden.shown = false;
  const below = env.node('below', 1200), shown = env.node('shown');
  queue.set('hidden', () => calls.push('hidden'));
  queue.set('below', () => calls.push('old'));
  queue.set('below', () => calls.push('latest'));
  queue.set('shown', () => calls.push('shown'));
  assert.equal(env.frames.size, 1);
  assert.equal(env.observer().options.rootMargin, '160px 0px');
  await env.tick(); assert.deepEqual(calls, ['shown']);
  hidden.shown = true; below.top = 900;
  env.observer().callback([]); await env.tick();
  assert.deepEqual(calls, ['shown', 'hidden', 'latest']);
  queue.flush(); await env.tick(); assert.equal(calls.length, 3);
  assert.equal(queue.stats().queued, 0); assert.equal(queue.stats().rendered, 3);
  queue.destroy();
});

test('an in-flight render finishes before the latest queued update begins', async () => {
  const env = environment(), queue = createChartQueue(env), calls = [];
  env.node('chart'); let resolve;
  queue.set('chart', () => {calls.push('first'); return new Promise(done => {resolve = done;});});
  await env.tick(); assert.equal(queue.stats().rendering, 1);
  queue.set('chart', () => calls.push('superseded'));
  queue.set('chart', () => calls.push('last'));
  await env.tick(); assert.deepEqual(calls, ['first']);
  resolve(); await env.tick(); await env.tick();
  assert.deepEqual(calls, ['first', 'last']); queue.destroy();
});

test('invalidation drops pending charts while preserving serialization of an active chart', async () => {
  const env = environment(), queue = createChartQueue(env), calls = [];
  env.node('chart'); let resolve;
  queue.set('chart', () => {calls.push('active'); return new Promise(done => {resolve = done;});});
  await env.tick();
  queue.set('chart', () => calls.push('stale')); queue.clear();
  queue.set('chart', () => calls.push('fresh')); await env.tick();
  assert.deepEqual(calls, ['active']); resolve(); await env.tick(); await env.tick();
  assert.deepEqual(calls, ['active', 'fresh']); queue.destroy();
});

test('rejected and synchronous renders can retry without an unhandled failure or an automatic loop', async () => {
  const env = environment(), failures = [], calls = [];
  const queue = createChartQueue({...env, onError: (error, id) => failures.push([id, error.message])});
  env.node('chart');
  queue.set('chart', () => {throw Error('sync');}); await env.tick();
  queue.set('chart', () => Promise.reject(Error('async'))); await env.tick();
  assert.equal(env.frames.size, 0);
  queue.set('chart', () => calls.push('retry')); await env.tick();
  assert.deepEqual(failures, [['chart', 'sync'], ['chart', 'async']]);
  assert.deepEqual(calls, ['retry']); queue.destroy();
});

test('background tabs wait for visibility and the no-observer fallback responds to scroll', async () => {
  const env = environment(false), queue = createChartQueue(env), calls = [];
  const chart = env.node('chart', 1400); env.document.hidden = true;
  queue.set('chart', () => calls.push('visible')); await env.tick();
  chart.top = 100; env.listeners.get('scroll')(); await env.tick(); assert.deepEqual(calls, []);
  env.document.hidden = false; env.docListeners.get('visibilitychange')(); await env.tick();
  assert.deepEqual(calls, ['visible']);
  queue.destroy(); assert.equal(env.listeners.size, 0); assert.equal(env.docListeners.size, 0);
  queue.set('chart', () => calls.push('destroyed')); await env.tick(); assert.deepEqual(calls, ['visible']);
});
