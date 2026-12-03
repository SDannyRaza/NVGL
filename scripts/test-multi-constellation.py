"""Scientific checks for reference-clock parameterization and real RINEX experiments."""
import sys
from pathlib import Path
import json
from datetime import datetime, timezone
from types import SimpleNamespace
import numpy as np

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'public/py'))
from spp.multi_constellation import clock_transform, solve, experiment
from spp.least_squares import enu_rotation
from spp import SPPEngine
import science_dispatcher as dispatch

T=clock_transform('GEC')
x=np.array([1.,2.,3.,8.,12.,-3.])
assert np.allclose((T@x)[3:],[8,20,5])
assert np.linalg.matrix_rank(T)==6
assert clock_transform('GEC',True).shape==(6,4)

class Synthetic:
    def __init__(self):
        self.truth=np.array([1540558.4804,5095312.7097,3502680.2935])
        self.reference=self.truth+np.array([10.,-15.,7.])
        self.obs=SimpleNamespace(time_system='GPS',epochs=[SimpleNamespace(flag=0,dt_gps=datetime(2026,9,14,tzinfo=timezone.utc))])
        R=enu_rotation(self.truth)
        self.data=[]
        for i,(az,el,system) in enumerate([(10,25,'G'),(100,55,'G'),(220,70,'G'),(40,60,'E'),(175,35,'E'),(290,50,'E'),(75,20,'C'),(200,65,'C'),(330,30,'C')]):
            a,e=np.radians([az,el]);unit=R.T@np.array([np.cos(e)*np.sin(a),np.cos(e)*np.cos(a),np.sin(e)])
            xyz=self.truth+unit*22e6
            self.data.append(dict(sat=system+str(i+1).zfill(2),system=system,code='C1C',xyz=xyz,el_deg=el,az_deg=az,
                                  pseudorange_m=22e6+100+{'G':0,'E':12,'C':-7}[system]))
        self.obs.epochs[0].observations={r['sat']:{} for r in self.data}
    def candidates(self,*args):return self.data,[]
    def evaluate(self,rows,state,systems,case):
        output=[];H=[];v=[]
        for row in rows:
            d=state[:3]-row['xyz'];rho=np.linalg.norm(d);h=np.r_[d/rho,[int(s==row['system']) for s in systems]]
            residual=row['pseudorange_m']-rho-state[3+systems.index(row['system'])]
            output.append(dict(**row, ecef_m=row['xyz'].tolist(), range_m=float(rho),
                               clock_m=0., iono_m=0., tropo_m=0., bias_m=0.,
                               corrected_m=row['pseudorange_m'], residual_m=float(residual)))
            H.append(h);v.append(residual)
        return output,H,v

engine=Synthetic()
for weighting in ['equal','elevation']:
    r=solve(engine,weighting=weighting)
    assert r['ok'],r
    assert np.linalg.norm(np.array(r['ecef_m'])-engine.truth)<1e-4
    assert abs(r['isb']['E']['metres']-12)<1e-5
    assert abs(r['isb']['C']['metres']+7)<1e-5
    assert r['rank']==6 and r['redundancy']==3
bad=solve(engine,common=True)
assert bad['ok'] and bad['residual_rms_m']>.1
assert np.linalg.norm(np.array(bad['ecef_m'])-engine.truth)>.1

missing=Synthetic()
missing.data=[r for r in missing.data if r['system']!='C']
unavailable=solve(missing)
assert not unavailable['ok'] and 'No usable observations' in unavailable['error']
degenerate=Synthetic()
for row in degenerate.data:
    row['xyz']=degenerate.data[0]['xyz'].copy()
rank_failure=solve(degenerate)
assert not rank_failure['ok'] and 'rank deficient' in rank_failure['error']

dispatch.ROOT=ROOT/'public/py'
_,orbit,_,real=dispatch._initialize('/api/spp/meta')
for index in [0,100]:
    requested_case=0 if index==0 else 4
    e=experiment(real,index,case=requested_case)
    assert len(e['configurations'])==7
    # Multi-constellation must honor the same user-selectable correction state
    # as single-constellation SPP; comparisons are fair only when the same case
    # is applied to every configuration.
    assert all(r['case']==requested_case for r in e['configurations'])
    assert e['common_clock']['case']==requested_case
    expected_all_on=requested_case==4
    assert all(all(r['corrections'].values())==expected_all_on for r in e['configurations'])
    assert all(e['common_clock']['corrections'].values())==expected_all_on
    for r in e['configurations']:
        assert r['unknown_count']==3+len(r['configuration'])
        if r['ok']:
            assert all(s['system'] in r['configuration'] for s in r['satellites'])
            assert r['rank']==r['unknown_count'] and r['redundancy']==r['count']-r['unknown_count']
            assert np.all(np.isfinite(r['state']))
    g=e['configurations'][0];baseline=real.solve(index,'gps',requested_case,10.)
    assert g['ok']==baseline['ok']
    if g['ok']: assert np.allclose(g['ecef_m'],baseline['ecef_m'],atol=1e-5,rtol=0)
    # Equivalent independent clock model for the same G/E/C observations.
    subset=SPPEngine(orbit)
    subset.candidates=lambda i,m,mask:([r for r in real.candidates(i,'multi',mask)[0] if r['system'] in 'GEC'],[])
    independent=subset.solve(index,'multi',requested_case,10.)
    combined=e['configurations'][-1]
    assert combined['ok']==independent['ok']
    if combined['ok']:
        assert np.allclose(combined['ecef_m'],independent['ecef_m'],atol=1e-5,rtol=0)
        for s in 'EC':assert abs(combined['isb'][s]['metres']-(independent['clocks'][s]['metres']-independent['clocks']['G']['metres']))<1e-5
        assert abs(combined['dop']['PDOP']-independent['dop']['PDOP'])<1e-6
    assert e['common_clock']['count']==combined['count']

lecture=json.loads((ROOT/'public/spp_multi_content.json').read_text(encoding='utf-8'))
assert [len(s['lessons']) for s in lecture]==[4,5,4,8,4,10,3]
assert all(s['source'] and all(l['definition'] and l['explanation'] and l['formula'] for l in s['lessons']) for s in lecture)
print('PASS synthetic ISB recovery, common-clock misspecification, WLS, seven real RINEX configurations, independent-clock equivalence, 38 source-referenced topics.')

for config, case, weighting in [('G', 0, 'equal'), ('EC', 4, 'elevation'), ('GEC', 4, 'equal')]:
    result = solve(real, systems=config, case=case, weighting=weighting)
    assert result['ok'], result.get('error')
    first = result['first_linearization']
    H, misclosures, weights = map(np.array, (first['H'], first['misclosures_m'], first['weights']))
    state0 = np.array(result['iterations'][0]['state'])
    for index, (observation, satellite) in enumerate(zip(first['observations'], result['satellites'])):
        assert observation['sat'] == satellite['sat']
        model_range = np.linalg.norm(state0[:3] - observation['ecef_m'])
        corrected = satellite['pseudorange_m'] + observation['clock_m'] - observation['iono_m'] - observation['tropo_m'] - observation['bias_m']
        np.testing.assert_allclose([model_range, corrected, corrected-model_range],
                                   [observation['range_m'], observation['corrected_m'], misclosures[index]], rtol=0, atol=1e-6)
        np.testing.assert_allclose(H[index,:3], (state0[:3]-observation['ecef_m'])/model_range)
        assert H[index,3:].tolist() == [1.] + [float(s == satellite['system']) for s in config[1:]]
        expected_weight = 1 if weighting == 'equal' else np.sin(np.radians(observation['el_deg']))**2
        np.testing.assert_allclose(weights[index], expected_weight)
    root_weight = np.sqrt(weights)
    recovered = np.linalg.lstsq(H * root_weight[:,None], misclosures * root_weight, rcond=None)[0]
    np.testing.assert_allclose(recovered, result['iterations'][0]['delta'], atol=1e-8)
    np.testing.assert_allclose(state0 + recovered, result['iterations'][1]['state'], atol=1e-8, rtol=0)
    enu = np.array(result['reference_enu_rotation']) @ (result['ecef_m'] - state0[:3])
    np.testing.assert_allclose(enu, result['enu_m'], atol=1e-9)
    assert 'first_linearization' not in solve(real, systems=config, case=case, detail=False)
print('PASS worked examples reproduce corrected observations, first weighted update and final ENU from the recorded solve.')
