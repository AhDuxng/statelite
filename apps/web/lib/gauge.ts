export const gaugeLabels = [0, 1, 5, 10, 25, 50, 100, 250, 500, 1000];
export const gaugeStartDeg = 135;
export const gaugeStepDeg = 30;
export const gaugeEndDeg = gaugeStartDeg + gaugeStepDeg * (gaugeLabels.length - 1);
export const gaugeCenter = 180;
export const gaugeRadius = 140;

export function valueToAngle(mbps: number): number {
  if (!Number.isFinite(mbps) || mbps <= 0) return gaugeStartDeg;
  if (mbps < 1) return gaugeStartDeg + gaugeStepDeg * mbps;
  const last = gaugeLabels[gaugeLabels.length - 1] ?? 1000;
  if (mbps >= last) return gaugeEndDeg;
  for (let i = 1; i < gaugeLabels.length - 1; i++) {
    const low = gaugeLabels[i] ?? 1;
    const high = gaugeLabels[i + 1] ?? last;
    if (mbps < high) {
      const fraction = Math.log(mbps / low) / Math.log(high / low);
      return gaugeStartDeg + gaugeStepDeg * (i + fraction);
    }
  }
  return gaugeEndDeg;
}

export function polar(angleDeg: number, radius: number, center = gaugeCenter): { x: number; y: number } {
  const radians = (angleDeg * Math.PI) / 180;
  return { x: center + radius * Math.cos(radians), y: center + radius * Math.sin(radians) };
}

export function arcPath(fromDeg: number, toDeg: number, radius = gaugeRadius): string {
  const start = polar(fromDeg, radius);
  const end = polar(Math.max(toDeg, fromDeg + 0.01), radius);
  const largeArc = toDeg - fromDeg > 180 ? 1 : 0;
  return `M${start.x.toFixed(1)} ${start.y.toFixed(1)} A${radius} ${radius} 0 ${largeArc} 1 ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
}

// Server and browser Math.cos differ in the last bits; rounding keeps SSR markup identical to the client's.
function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export interface GaugeTick {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  major: boolean;
}

export function gaugeTicks(): GaugeTick[] {
  const ticks: GaugeTick[] = [];
  for (let angle = gaugeStartDeg; angle <= gaugeEndDeg + 0.001; angle += 6) {
    const major = Math.round(angle - gaugeStartDeg) % gaugeStepDeg === 0;
    const outer = polar(angle, 126);
    const inner = polar(angle, major ? 116 : 121);
    ticks.push({ x1: round2(outer.x), y1: round2(outer.y), x2: round2(inner.x), y2: round2(inner.y), major });
  }
  return ticks;
}

export function gaugeLabelPositions(): { value: number; x: number; y: number }[] {
  return gaugeLabels.map((value, index) => {
    const point = polar(gaugeStartDeg + gaugeStepDeg * index, 100);
    return { value, x: round2(point.x), y: round2(point.y + 4) };
  });
}
