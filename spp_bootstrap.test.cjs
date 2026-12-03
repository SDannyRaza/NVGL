'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {spawnSync} = require('node:child_process');

test('SPP startup data are small, complete and fresh for every bundled scientific source', () => {
  const file = path.join(__dirname, 'public/data/spp_bootstrap.json');
  const artifact = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(artifact.schema, 1);
  assert.deepEqual(artifact.context, {epoch: 0, mode: 'gps', case: 0, mask: 10});
  assert.ok(fs.statSync(file).size < 500000, 'Keep the initial scientific payload below 500 kB');
  assert.ok(artifact.sources['/py/science-cache.pkl.gz']);
  assert.ok(artifact.sources['/py/spp/epoch_solver.py']);
  for (const [url, expected] of Object.entries(artifact.sources)) {
    const buffer = fs.readFileSync(path.join(__dirname, 'public', url));
    const bytes = url.endsWith('.gz') ? buffer : Buffer.from(buffer.toString('utf8').replace(/\r\n/g, '\n'));
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), expected,
      'Stale SPP bootstrap source: ' + url);
  }
  assert.equal(artifact.metadata.epochs.length, artifact.metadata.epoch_count);
  assert.equal(artifact.cases.length, 5);
  for (const result of artifact.cases) {
    assert.equal(result.ok, true);
    assert.equal(result.epoch_index, 0);
    assert.deepEqual(result.systems, ['G']);
    assert.ok(result.iterations.length > 0);
    assert.ok(result.satellites.length >= 4);
    assert.ok(result.error_analysis, 'Retain correction and uncertainty diagnostics');
  }
});

test('SPP bootstrap equals complete live Python API results, including all five correction cases', () => {
  const result = spawnSync('python', ['scripts/generate-spp-bootstrap.py', '--check'], {
    cwd: __dirname, encoding: 'utf8', timeout: 120000,
  });
  assert.equal(result.status, 0, result.stdout + '\n' + result.stderr);
  process.stdout.write(result.stdout);
});

test('bootstrap comparison accepts roundoff but rejects changed data and structure', () => {
  const code = `
import runpy
compare = runpy.run_path('scripts/generate-spp-bootstrap.py')['compare_payload']
compare({'position_m': 6000000.0}, {'position_m': 6000000.00000001})
compare({'delta': 0.0}, {'delta': 1e-9})
compare({'covariance_enu_m2': [[426.10130017209747]]},
        {'covariance_enu_m2': [[426.1013000368825]]})
for a,b in [({'position_m':6000000.0},{'position_m':6000000.01}),
            ({'clock_s':0.001},{'clock_s':0.001000001}),
            ({'covariance_enu_m2': [[426.1013]]},{'covariance_enu_m2': [[426.1113]]}),
            ({'hash':'a'},{'hash':'b'}),({'count':4},{'count':5}),
            ({'rows':[1,2]},{'rows':[1]}),({'a':1},{'b':1})]:
    try: compare(a,b)
    except ValueError: pass
    else: raise AssertionError((a,b))
`;
  const result = spawnSync('python', ['-c', code], {cwd: __dirname, encoding:'utf8'});
  assert.equal(result.status, 0, result.stdout + result.stderr);
});
