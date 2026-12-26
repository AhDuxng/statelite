import type { ChartDistribution } from '@statelite/api-client/types';

export interface Tick {
  at: number;
  value: number;
}

function tickStep(span: number, count: number): number {
  const raw = span / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const ratio = raw / power;
  if (ratio > 5) return 10 * power;
  if (ratio > 2) return 5 * power;
  if (ratio > 1) return 2 * power;
  return power;
}

export interface Scale {
  max: number;
  ticks: Tick[];
}

export function scaleFromZero(highest: number, count: number): Scale {
  if (!(highest > 0)) return { max: 1, ticks: [{ at: 0, value: 0 }] };
  const step = tickStep(highest, count);
  const steps = Math.ceil(highest / step - 1e-9);
  const max = steps * step;
  return { max, ticks: Array.from({ length: steps + 1 }, (_, index) => ({ at: index / steps, value: Number((index * step).toPrecision(12)) })) };
}

export function thinTicks(ticks: Tick[], most: number): Tick[] {
  const every = Math.ceil(ticks.length / most);
  return ticks.filter((_, index) => index % every === 0);
}

export function edgeTicks(edges: number[], most: number): Tick[] {
  const last = edges.length - 1;
  return thinTicks(
    edges.map((value, index) => ({ at: index / last, value })),
    most,
  );
}

export function positionIn(edges: number[], value: number): number {
  const first = edges[0] ?? 0;
  const last = edges[edges.length - 1] ?? first;
  return last > first ? Math.min(1, Math.max(0, (value - first) / (last - first))) : 0;
}

export interface Curve {
  x: number[];
  share: number[];
}

export interface Range {
  first: number;
  last: number;
}

export function histogramRange(...distributions: ChartDistribution[]): Range {
  return {
    first: Math.min(...distributions.map(({ edges }) => edges[0] ?? 0)),
    last: Math.max(...distributions.map(({ edges }) => edges[edges.length - 1] ?? 0)),
  };
}

// The curve starts at 0% on the left edge and stops at the right edge, below 100% when values lie beyond it.
export function cdfCurve({ cdf }: ChartDistribution, { first, last }: Range): Curve {
  const points = cdf.filter((point) => point.value <= last);
  const curve: Curve = { x: points.map((point) => point.value), share: points.map((point) => point.share) };
  if ((curve.x[0] ?? last) > first) {
    curve.x.unshift(first);
    curve.share.unshift(0);
  }
  if ((curve.x[curve.x.length - 1] ?? first) < last) {
    curve.x.push(last);
    curve.share.push(curve.share[curve.share.length - 1] ?? 0);
  }
  return curve;
}

// Both curves on the values of either one; a step curve keeps its share until its next value.
export function onSameValues(a: Curve, b: Curve): [Curve, Curve] {
  const x = [...new Set([...a.x, ...b.x])].sort((left, right) => left - right);
  const follow = (curve: Curve): Curve => {
    let next = 0;
    const share = x.map((value) => {
      while (next < curve.x.length && (curve.x[next] ?? 0) <= value) next += 1;
      return curve.share[next - 1] ?? 0;
    });
    return { x, share };
  };
  return [follow(a), follow(b)];
}

// Percent of the tests at x or better: at least x when higher is better, at most x when lower is better.
export function shareReaching(curve: Curve, index: number, higherIsBetter: boolean): number {
  if (!higherIsBetter) return curve.share[index] ?? 0;
  return 100 - (index > 0 ? (curve.share[index - 1] ?? 0) : 0);
}
