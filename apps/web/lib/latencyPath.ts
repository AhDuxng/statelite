export function latencyShares(accessMs: number, groundMs: number): [number, number] {
  const total = accessMs + groundMs;
  if (!(total > 0)) return [0.5, 0.5];
  return [accessMs / total, groundMs / total];
}

const popCityCodes = ['sgn'] as const;

export type PopCity = (typeof popCityCodes)[number];

export function popCity(pop: string | null | undefined): PopCity | null {
  const prefix = pop?.slice(0, 3).toLowerCase();
  return popCityCodes.find((code) => code === prefix) ?? null;
}
