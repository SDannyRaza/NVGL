"""Single-frequency GPS/Galileo/BeiDou experiments, Odijk (2017), 21.59-21.63.
Biases are effective receiver-clock differences in metres, not pure time transfer.
"""
from math import degrees, isfinite, radians, sin
import numpy as np
from gnss_orbit import ecef_to_geodetic
from .least_squares import linear_step, enu_rotation, dops
from .error_models import C

CONFIGURATIONS = ('G', 'E', 'C', 'GE', 'GC', 'EC', 'GEC')
FULL_CORRECTION_CASE = 4  # epoch_solver.PRESET_BITS[4] == 63: all six implemented corrections ON.


def clock_transform(systems, common=False):
    """Independent clocks = T * [XYZ, reference clock, other-minus-reference ISBs]."""
    k = len(systems)
    T = np.zeros((3+k, 4 if common else 3+k))
    T[:3, :3] = np.eye(3)
    T[3:, 3] = 1
    if not common:
        T[4:, 4:] = np.eye(k-1)
    return T


def solve(engine, index=0, systems='GEC', case=4, mask=10., common=False, weighting='equal', detail=True):
    from .epoch_solver import correction_flags
    if systems not in CONFIGURATIONS or weighting not in ('equal', 'elevation'):
        raise ValueError('Choose G, E, C, GE, GC, EC or GEC and equal/elevation weights')
    if not 0 <= index < len(engine.obs.epochs) or not isfinite(mask) or not 5 <= mask <= 45:
        raise ValueError('Invalid epoch or elevation mask (5 to 45 degrees)')
    flags = correction_flags(case)
    n = 4 if common else 3+len(systems)
    result = dict(epoch_index=index, epoch_gps=engine.obs.epochs[index].dt_gps.isoformat(),
                  configuration=systems, reference_system=systems[0], common_clock=common,
                  weighting=weighting, case=case, corrections=flags, unknown_count=n,
                  unknowns=['X','Y','Z','b_'+systems[0]]+([] if common else ['B_'+s for s in systems[1:]]))
    try:
        if engine.obs.time_system != 'GPS' or engine.obs.epochs[index].flag not in (0, 1):
            raise ValueError('Ordinary observations with GPS timestamps are required')
        if not np.all(np.isfinite(engine.reference)) or not 6e6 < np.linalg.norm(engine.reference) < 7e6:
            raise ValueError('A valid terrestrial approximate receiver position is required')
        candidates, rejected = engine.candidates(index, 'multi', mask)
        candidates = [r for r in candidates if r['system'] in systems]
        result.update(observed_count=sum(s[0] in systems for s in engine.obs.epochs[index].observations), count=len(candidates), redundancy=len(candidates)-n,
                      rejected=[r for r in rejected if r['sat'][0] in systems])
        missing = [s for s in systems if not any(r['system']==s for r in candidates)]
        if missing:
            raise ValueError('No usable observations for requested system(s): '+', '.join(missing))
        if len(candidates) < n:
            raise ValueError(f'{len(candidates)} usable observations for {n} unknowns')
        T = clock_transform(systems, common)
        state = np.r_[engine.reference, np.zeros(n-3)]
        history = []
        def evaluate(x):
            rows, H, v = engine.evaluate(candidates, T@x, list(systems), case)
            A = np.asarray(H)@T
            weights = np.array([max(sin(radians(r['el_deg'])), .05)**2 if weighting=='elevation' else 1. for r in rows])
            delta, Q, work = linear_step(A*np.sqrt(weights[:,None]), np.asarray(v)*np.sqrt(weights))
            return rows, A, np.asarray(v), weights, delta, Q, work
        for k in range(15):
            rows,A,v,weights,delta,Q,work = evaluate(state)
            if detail and k == 0:
                # Keep the system actually solved at the initial position. The
                # final design and post-fit residuals cannot reproduce this step.
                terms = ('sat', 'ecef_m', 'range_m', 'clock_m', 'iono_m',
                         'tropo_m', 'bias_m', 'corrected_m', 'el_deg')
                first_linearization = dict(
                    observations=[{key: row[key] for key in terms} for row in rows],
                    H=A.tolist(), misclosures_m=v.tolist(), weights=weights.tolist(),
                )
            history.append(dict(iteration=k+1, state=state.tolist(), delta=delta.tolist(),
                                position_update_m=float(np.linalg.norm(delta[:3])), rank=work['rank']))
            state = state+delta
            if np.max(np.abs(delta)) < 1e-4:
                break
        else:
            raise ValueError('No convergence within 15 iterations')
        rows,A,v,weights,delta,Q,work = evaluate(state)
        if any(r['el_deg'] < mask for r in rows):
            raise ValueError('A satellite crossed the elevation mask at the converged position')
        _, geometric_Q, _ = linear_step(A, v)
        lat,lon,height = ecef_to_geodetic(*state[:3])
        enu = enu_rotation(engine.reference)@(state[:3]-engine.reference)
        result.update(ok=True, state=state.tolist(), ecef_m=state[:3].tolist(),
                      geodetic=dict(lat_deg=degrees(lat),lon_deg=degrees(lon),height_m=height),
                      enu_m=enu.tolist(), residual_rms_m=float(np.sqrt(np.mean(v*v))),
                      isb={s:dict(metres=float(state[4+i]),nanoseconds=float(state[4+i]/C*1e9)) for i,s in enumerate(systems[1:])} if not common else {},
                      dop=dops(geometric_Q,state[:3]), rank=work['rank'], condition=work['condition'],
                      weighted_cofactor=Q.tolist(), iterations=history)
        if detail:
            result.update(first_linearization=first_linearization,
                          reference_enu_rotation=enu_rotation(engine.reference).tolist(),
                          H=A.tolist(), misclosures_m=v.tolist(), weights=weights.tolist(),
                          satellites=[dict(sat=r['sat'],system=r['system'],code=r['code'],az_deg=r['az_deg'],
                          el_deg=r['el_deg'],pseudorange_m=r['pseudorange_m'],residual_m=r['residual_m'],
                          ecef_m=r['ecef_m']) for r in rows])
    except (ValueError,ArithmeticError,np.linalg.LinAlgError) as error:
        result.update(ok=False,error=str(error))
    return result


def experiment(engine, index=0, case=FULL_CORRECTION_CASE, mask=10., weighting='equal'):
    # The teaching dashboard defines multi-constellation SPP as a fully corrected
    # broadcast-code solution. Omission experiments belong to the single-system lab.
    case = FULL_CORRECTION_CASE
    return dict(configurations=[solve(engine,index,s,case,mask,weighting=weighting) for s in CONFIGURATIONS],
                common_clock=solve(engine,index,'GEC',case,mask,common=True,weighting=weighting))


def series(engine, start=0, stop=10, systems='GEC', case=FULL_CORRECTION_CASE, mask=10., weighting='equal', common=False):
    case = FULL_CORRECTION_CASE
    if start < 0 or stop <= start or stop-start > 25 or stop > len(engine.obs.epochs):
        raise ValueError('Request 1 to 25 consecutive epochs within the dataset')
    return dict(results=[solve(engine,i,systems,case,mask,common,weighting,False) for i in range(start,stop)])
