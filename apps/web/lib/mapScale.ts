export type MapMetric = 'dl' | 'ul' | 'rtt';

export const scaleColors = ['#CFEDEF', '#8ED0D6', '#39ACB6', '#1F7F88', '#0E4F55'];

export const metricBreaks: Record<MapMetric, number[]> = {
  dl: [25, 50, 100, 200],
  ul: [5, 10, 20, 40],
  rtt: [100, 70, 50, 35],
};

export function colorFor(metric: MapMetric, value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '#D5DFE2';
  const breaks = metricBreaks[metric];
  let index = 0;
  for (const limit of breaks) {
    const passed = metric === 'rtt' ? value <= limit : value >= limit;
    if (passed) index += 1;
  }
  return scaleColors[index] ?? scaleColors[0] ?? '#CFEDEF';
}

export function stepExpression(metric: MapMetric, valueExpression: unknown): unknown[] {
  const breaks = metricBreaks[metric];
  if (metric === 'rtt') {
    const ascending = breaks.slice().reverse();
    const colors = scaleColors.slice().reverse();
    const expression: unknown[] = ['step', valueExpression, colors[0]];
    ascending.forEach((limit, index) => expression.push(limit, colors[index + 1]));
    return expression;
  }
  const expression: unknown[] = ['step', valueExpression, scaleColors[0]];
  breaks.forEach((limit, index) => expression.push(limit, scaleColors[index + 1]));
  return expression;
}
