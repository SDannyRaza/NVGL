/* Scientific computation stays off the UI thread; load only the active engine. */
'use strict';
const PYODIDE_BASE = 'https://cdn.jsdelivr.net/pyodide/v0.29.3/full/';
let runtimePromise;
let pythonRuntime;
let manifest;
let requestQueue = Promise.resolve();
let numpyLoaded = false;
let numpyPromise;
let rinexReady = false;
let backgroundRequest = false;
const loaded = new Map();
const installed = new Set();
const prefetched = new Map();
const downloadJobs = [];
let activeDownloads = 0;
function progress(message) { self.postMessage({kind:'progress', message, background:backgroundRequest}); }

// Transfer the small active module and compact cache while WebAssembly starts.
// A shared four-request limit also applies to ordinary streamed file downloads.
function download(task) {
  return new Promise((resolve, reject) => {
    downloadJobs.push({task, resolve, reject});
    drainDownloads();
  });
}
function drainDownloads() {
  while (activeDownloads < 4 && downloadJobs.length) {
    const job = downloadJobs.shift();
    activeDownloads++;
    Promise.resolve().then(job.task).then(job.resolve, job.reject).finally(() => {
      activeDownloads--;
      drainDownloads();
    });
  }
}
function assetURL(pathname) {
  const version = manifest.versions?.[pathname];
  return pathname + (version ? '?v=' + version : '');
}
function prefetchGroups(groups) {
  for (const group of groups) for (const pathname of manifest.groups[group] || []) {
    if (installed.has(pathname) || prefetched.has(pathname)) continue;
    const url = assetURL(pathname);
    const pending = download(async () => {
      const response = await fetch(url);
      if (!response.ok) throw new Error('Missing laboratory asset: ' + pathname);
      return new Uint8Array(await response.arrayBuffer());
    });
    // The corresponding loadAsset awaits failures; do not create an unhandled
    // rejection if a background prefetch fails before that group is installed.
    pending.catch(() => {});
    prefetched.set(pathname, pending);
  }
}
function routeGroups(route) {
  const groups = ['base'];
  if (/^\/api\/(signals\/|orbit(?:\/|$)|spp\/)/.test(route)) {
    groups.push('science');
    if (route.startsWith('/api/spp/') && route !== '/api/spp/coordinates') groups.push('spp');
  }
  return groups;
}

async function loadAsset(pathname) {
  if (loaded.has(pathname)) return loaded.get(pathname);
  const pending = (async () => {
    const destination = '/lab' + (pathname.startsWith('/py/') ? pathname.slice(3) : pathname);
    pythonRuntime.FS.mkdirTree(destination.slice(0, destination.lastIndexOf('/')));
    if (prefetched.has(pathname)) {
      pythonRuntime.FS.writeFile(destination, await prefetched.get(pathname));
    } else await download(async () => {
      const response = await fetch(assetURL(pathname));
      if (!response.ok) throw new Error('Missing laboratory asset: ' + pathname);
      const reader = response.body?.getReader();
      if (reader) {
        const stream = pythonRuntime.FS.open(destination, 'w');
        try {
          for (;;) {
            const {done, value} = await reader.read();
            if (done) break;
            pythonRuntime.FS.write(stream, value, 0, value.length);
          }
        } finally { pythonRuntime.FS.close(stream); reader.releaseLock(); }
      } else pythonRuntime.FS.writeFile(destination, new Uint8Array(await response.arrayBuffer()));
    });
    prefetched.delete(pathname);
    installed.add(pathname);
  })();
  loaded.set(pathname, pending);
  try { await pending; } catch(error) { loaded.delete(pathname); prefetched.delete(pathname); installed.delete(pathname); throw error; }
}
async function loadGroup(group) {
  const paths = manifest.groups[group];
  if (!paths) throw new Error('Unknown scientific asset group: ' + group);
  let cursor = 0;
  await Promise.all(Array.from({length: Math.min(4, paths.length)}, async () => {
    while(cursor < paths.length) await loadAsset(paths[cursor++]);
  }));
}
async function initialize(route) {
  progress('Loading the browser mathematics engine...');
  const manifestRequest = fetch('/python-assets.json', {cache:'no-cache'}).then(response => {
    if (!response.ok) throw new Error('Missing scientific asset manifest.');
    return response.json();
  }).then(value => {
    manifest = value;
    prefetchGroups(routeGroups(route));
    return value;
  });
  importScripts(PYODIDE_BASE + 'pyodide.js');
  [pythonRuntime, manifest] = await Promise.all([loadPyodide({indexURL:PYODIDE_BASE}), manifestRequest]);
  pythonRuntime.FS.mkdirTree('/lab');
  await loadGroup('base');
  pythonRuntime.runPython('import sys; sys.path.insert(0, "/lab"); from science_dispatcher import handle_request, initialize_rinex_async');
  return pythonRuntime.globals.get('handle_request');
}
async function dispatch(data) {
  backgroundRequest = Boolean(data.background);
  try {
    if (!runtimePromise) runtimePromise = initialize(data.route).catch(error => {
      runtimePromise = null; loaded.clear(); installed.clear(); prefetched.clear(); numpyLoaded = false; numpyPromise = null; rinexReady = false;
      throw error;
    });
    const handler = await runtimePromise;
    if (data.route === '/api/view') {
      if (!rinexReady) {
        progress('Loading the observation and navigation files...');
        await loadGroup('rinex');
        progress('Indexing RINEX records in asynchronous batches...');
        await pythonRuntime.runPythonAsync('await initialize_rinex_async()');
        rinexReady = true;
      }
    } else if (/^\/api\/(signals\/|orbit(?:\/|$)|spp\/)/.test(data.route)) {
      if (!manifest.groups.science.every(path => installed.has(path))) progress('Preparing the requested scientific module...');
      if (data.route.startsWith('/api/spp/') && data.route !== '/api/spp/coordinates') {
        if (!numpyLoaded && !numpyPromise) numpyPromise = pythonRuntime.loadPackage('numpy').then(() => {numpyLoaded = true;}).catch(error => {numpyPromise = null; throw error;});
        await Promise.all([loadGroup('science'), loadGroup('spp'), numpyPromise]);
      } else await loadGroup('science');
    }
    const output = JSON.parse(handler(data.method, data.route, JSON.stringify(data.query || {}), JSON.stringify(data.body || {})));
    self.postMessage({id:data.id, kind:'response', status:output.status, data:output.data});
    self.postMessage({kind:'ready',background:backgroundRequest});
  } catch(error) {
    self.postMessage({id:data.id, kind:'failure', message:String(error?.message || error)});
  }
}
self.onmessage = ({data}) => { requestQueue = requestQueue.then(() => dispatch(data)).catch(error => {
  self.postMessage({id:data.id, kind:'failure', message:String(error?.message || error)});
}); };
