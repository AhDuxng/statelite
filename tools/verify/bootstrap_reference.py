"""Reference values for the bootstrap confidence interval of the median (docs/05 §8.4, docs/09 §2).

python3 -I bootstrap_reference.py > ../../server/internal/stats/testdata/bootstrap_scipy.json
Needs numpy and scipy. For each data set it runs scipy.stats.bootstrap(method='percentile') with
200,000 resamples and records the interval plus acceptance bands: the 1.5%-3.5% and 96.5%-98.5%
quantiles of scipy's bootstrap distribution. statelite draws 2,000 resamples with its own PCG
stream, so its endpoints differ by Monte Carlo error and must fall inside those bands.
"""
import json

import numpy as np
from scipy import stats

datasets = {
    'two': [380.0, 470.0],
    'five': [374.2, 427.5, 447.0, 480.1, 487.3],
    'eightDevices': [395.0, 402.4, 420.0, 447.2, 464.0, 470.8, 473.0, 480.0],
    'ties': [10.0, 10.0, 10.0, 12.0, 12.0, 15.0, 15.0, 15.0, 20.0],
    'lognormal30': [round(float(x), 3) for x in np.random.default_rng(20261210).lognormal(5.5, 0.4, 30)],
}

out = []
for name, values in datasets.items():
    data = np.asarray(values)
    res = stats.bootstrap((data,), np.median, n_resamples=200_000, method='percentile',
                          confidence_level=0.95, random_state=np.random.default_rng(1))
    dist = res.bootstrap_distribution
    out.append({
        'name': name,
        'values': values,
        'lo': float(res.confidence_interval.low),
        'hi': float(res.confidence_interval.high),
        'loBand': [float(np.percentile(dist, 1.5)), float(np.percentile(dist, 3.5))],
        'hiBand': [float(np.percentile(dist, 96.5)), float(np.percentile(dist, 98.5))],
    })
print(json.dumps({'source': f'scipy {__import__("scipy").__version__}, numpy {np.__version__}', 'cases': out}, indent=2))
