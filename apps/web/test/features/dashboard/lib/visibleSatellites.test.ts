import { describe, expect, it } from 'vitest';
import { countVisible, toSatrecs, type OrbitalElements } from '@/features/dashboard/lib/visibleSatellites';

// Twelve Starlink element sets from CelesTrak (2026-12-25). Seen from Hanoi at 14:00 UTC that day the first four
// stand 39 to 51 degrees above the horizon, the next four 6 to 14 degrees and the last four are below it. An orbit
// model without SGP4 (two-body motion with secular J2 rates) puts each within one degree of these elevations.
const elements: OrbitalElements = {
  NORAD_CAT_ID: [49740, 56535, 57070, 57815, 47638, 47978, 48097, 48140, 44714, 44718, 44725, 44744],
  EPOCH: [
    '2026-12-25T08:00:01.999872',
    '2026-12-25T02:51:05.300640',
    '2026-12-25T02:21:09.647712',
    '2026-12-25T04:27:44.351136',
    '2026-12-25T06:15:30.826944',
    '2026-12-25T04:42:09.417312',
    '2026-12-25T02:28:28.879392',
    '2026-12-24T09:42:26.429184',
    '2026-12-25T05:26:41.610336',
    '2026-12-25T04:40:55.588512',
    '2026-12-25T05:28:39.838368',
    '2026-12-25T06:05:41.591904',
  ],
  MEAN_MOTION: [15.79584276, 15.27575498, 15.275771, 15.27580004, 15.80774567, 15.55104303, 15.42768609, 15.65622735, 15.7420909, 15.74636715, 15.83918653, 15.42502102],
  ECCENTRICITY: [0.00011237, 0.00011951, 8.537e-5, 0.00012357, 0.00072814, 0.00030161, 0.00024468, 0.00025735, 0.00039973, 0.00013441, 0.00027182, 0.00045687],
  INCLINATION: [53.1587, 43.0033, 43.0028, 43.0022, 53.147, 53.1569, 53.1533, 53.1567, 53.1421, 53.1443, 53.1398, 53.0534],
  RA_OF_ASC_NODE: [246.7181, 26.453, 256.1387, 33.8099, 31.9469, 53.0068, 237.4131, 247.1479, 215.1578, 215.3293, 231.3178, 297.8411],
  ARG_OF_PERICENTER: [82.028, 268.8092, 265.4708, 269.083, 38.7594, 41.1439, 127.2232, 143.4582, 114.2537, 154.0085, 114.2634, 55.6447],
  MEAN_ANOMALY: [86.6935, 91.2623, 94.6046, 90.988, 321.3949, 318.9799, 232.8998, 216.661, 245.89, 206.1002, 245.8674, 304.499],
  BSTAR: [0.0034369545, 5.544614e-6, 2.2037287e-5, 3.7960326e-5, 0.00058223535, 0.00041204846, 0.00042303667, 0.00035215285, 0.00098132793, 0.0003659655, 0.00044295862, 0.00042746771],
  MEAN_MOTION_DOT: [0.00693158, -1.1e-6, 3.44e-6, 7.83e-6, 0.00115415, 0.00027848, 0.00018419, 0.0003572, 0.00145772, 0.00054366, 0.00101289, 0.00018453],
  MEAN_MOTION_DDOT: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
};

const hanoi = { lat: 21.0278, lon: 105.8342 };
const at = new Date('2026-12-25T14:00:00Z');

describe('countVisible', () => {
  const satrecs = toSatrecs(elements);

  it('counts the satellites at or above the minimum elevation', () => {
    expect(countVisible(satrecs, hanoi, at, 25)).toEqual({ visible: 4, tracked: 12 });
  });

  it('follows the minimum elevation it is given', () => {
    expect(countVisible(satrecs, hanoi, at, 0).visible).toBe(8);
    expect(countVisible(satrecs, hanoi, at, 60).visible).toBe(0);
  });

  it('depends on where the observer stands', () => {
    const antipode = { lat: -hanoi.lat, lon: hanoi.lon - 180 };
    expect(countVisible(satrecs, antipode, at, 25).visible).toBe(0);
  });
});

describe('toSatrecs', () => {
  it('builds one record per catalog row', () => {
    expect(toSatrecs(elements)).toHaveLength(12);
  });

  it('rejects a catalog whose columns differ in length', () => {
    expect(() => toSatrecs({ ...elements, EPOCH: elements.EPOCH.slice(0, 5) })).toThrow('row 5 is incomplete');
  });
});
