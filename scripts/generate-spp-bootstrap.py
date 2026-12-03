"""Generate the exact first-epoch SPP payload served before WebAssembly is ready.

Run ``python scripts/generate-spp-bootstrap.py`` after changing bundled science
inputs, or pass ``--check`` to verify the checked-in payload without writing it.
No solver fields are removed, approximated or substituted with example values.
"""
import argparse
import hashlib
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'public'
OUTPUT = PUBLIC / 'data/spp_bootstrap.json'
CONTEXT = {'epoch': 0, 'mode': 'gps', 'case': 0, 'mask': 10}
SOURCES = (
    '/py/science-cache.pkl.gz',
    '/py/science-cache.json',
    '/py/science_dispatcher.py',
    '/py/gnss_orbit.py',
    '/py/orbit_geometry.py',
    '/py/signal_engine.py',
    '/py/spp/__init__.py',
    '/py/spp/epoch_solver.py',
    '/py/spp/error_analysis.py',
    '/py/spp/error_models.py',
    '/py/spp/least_squares.py',
    '/data/COM14___9600_260914_111044.26O',
    '/data/COM14___9600_260914_111044.26P',
)


def source_hash(url):
    data = (PUBLIC / url.lstrip('/')).read_bytes()
    # Git may check out CRLF on Windows; text parsers treat both forms alike.
    if not url.endswith('.gz'):
        data = data.replace(b'\r\n', b'\n')
    return hashlib.sha256(data).hexdigest()


def generate():
    sys.path.insert(0, str(PUBLIC / 'py'))
    import science_dispatcher as dispatcher

    dispatcher.ROOT = PUBLIC / 'py'
    dispatcher._science = None
    dispatcher._spp = None

    def request(route, query=None):
        envelope = json.loads(dispatcher.handle_request('GET', route, json.dumps(query or {})))
        if envelope['status'] != 200:
            raise RuntimeError(f'{route}: {envelope["data"]}')
        return envelope['data']

    cache = json.loads((PUBLIC / 'py/science-cache.json').read_text(encoding='utf-8'))
    for url, expected in cache['sources'].items():
        if source_hash(url) != expected:
            raise RuntimeError('Stale science cache; run python scripts/prepare-science-cache.py')
    if source_hash('/py/science-cache.pkl.gz') != cache['bundle_sha256']:
        raise RuntimeError('Science cache checksum does not match its metadata')

    metadata = request('/api/spp/meta')
    cases = [request('/api/spp/epoch', {**CONTEXT, 'case': case}) for case in range(5)]
    if any(not result.get('ok') for result in cases):
        raise RuntimeError('The default first-epoch solution is unavailable; do not publish a fabricated preview')
    return {
        'schema': 1,
        'context': CONTEXT,
        'provenance': 'Exact bundled-RINEX solver output; generated before deployment by the same Python SPP engine.',
        'sources': {url: source_hash(url) for url in SOURCES},
        'metadata': metadata,
        'cases': cases,
    }


def compare_payload(saved, live, path='root'):
    """Keep structure exact; permit floating-point roundoff across BLAS platforms."""
    if isinstance(saved, dict) and isinstance(live, dict):
        if saved.keys() != live.keys():
            raise ValueError(f'{path}: different fields')
        for key in saved:
            compare_payload(saved[key], live[key], f'{path}.{key}')
    elif isinstance(saved, list) and isinstance(live, list):
        if len(saved) != len(live):
            raise ValueError(f'{path}: different lengths')
        for i, (a, b) in enumerate(zip(saved, live)):
            compare_payload(a, b, f'{path}[{i}]')
    elif isinstance(saved, float) and isinstance(live, float):
        # Seconds must not inherit a distance-scale absolute tolerance.
        time_value = any(token in path for token in ('_s.', '_s[', 'seconds')) or path.endswith('_s')
        tolerance = 1e-14 if time_value else 1e-7
        # Residual-derived variances amplify roundoff through squaring and
        # covariance propagation; use a relative tolerance in squared units.
        squared_value = any(token in path for token in ('covariance_', '_m2', 'variance'))
        relative = 1e-8 if squared_value else 1e-12
        if not math.isclose(saved, live, rel_tol=relative, abs_tol=tolerance):
            raise ValueError(f'{path}: saved={saved!r}, live={live!r}')
    elif type(saved) is not type(live) or saved != live:
        raise ValueError(f'{path}: saved={saved!r}, live={live!r}')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='Verify source freshness and exact solver equality without writing')
    args = parser.parse_args()
    artifact = generate()
    if args.check:
        saved = json.loads(OUTPUT.read_text(encoding='utf-8'))
        try:
            compare_payload(saved, artifact)
        except ValueError as error:
            raise SystemExit(f'SPP bootstrap mismatch: {error}. Regenerate if scientific inputs changed.')
        print('PASS SPP bootstrap source checksums, complete metadata and all five exact first-epoch solver payloads.')
        return
    serialized = json.dumps(artifact, ensure_ascii=False, allow_nan=False, separators=(',', ':')) + '\n'
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(serialized, encoding='utf-8', newline='\n')
    print(f'Prepared SPP bootstrap: {len(serialized.encode("utf-8"))} bytes, {len(artifact["cases"])} complete cases, '
          f'{artifact["metadata"]["epoch_count"]} recorded epochs.')


if __name__ == '__main__':
    main()
