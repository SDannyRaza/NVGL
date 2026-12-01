const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
test('multi-constellation clocks, ISBs and weighted estimation match analytic and real-data checks',()=>{
  const result=spawnSync('python',['scripts/test-multi-constellation.py'],{encoding:'utf8',timeout:120000});
  assert.equal(result.status,0,result.stdout+'\n'+result.stderr);
  process.stdout.write(result.stdout);
});
