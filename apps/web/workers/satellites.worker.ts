import type { SatRec } from 'satellite.js';
import { countVisible, toSatrecs, type SatelliteCatalog, type SkyReply, type SkyRequest } from '@/features/dashboard/lib/visibleSatellites';

const catalogUrl = '/data/starlink-satellites.json';
const catalogMaxAgeMs = 6 * 3_600_000;

interface Loaded {
  catalog: SatelliteCatalog;
  satrecs: SatRec[];
  loadedAt: number;
}

let loading: Promise<Loaded> | null = null;

async function load(): Promise<Loaded> {
  const response = await fetch(catalogUrl);
  if (!response.ok) throw new Error(`satellite catalog: status ${response.status}`);
  const catalog = (await response.json()) as SatelliteCatalog;
  return { catalog, satrecs: toSatrecs(catalog.elements), loadedAt: Date.now() };
}

async function current(): Promise<Loaded> {
  const loaded = loading ? await loading : null;
  if (loaded && Date.now() - loaded.loadedAt < catalogMaxAgeMs) return loaded;
  loading = load();
  return loading;
}

self.onmessage = async (event: MessageEvent<SkyRequest>) => {
  const { id, place, at } = event.data;
  try {
    const { catalog, satrecs } = await current();
    const count = countVisible(satrecs, place, new Date(at), catalog.minElevationDeg);
    self.postMessage({ id, ok: true, fetchedAt: catalog.fetchedAt, minElevationDeg: catalog.minElevationDeg, ...count } satisfies SkyReply);
  } catch {
    loading = null;
    self.postMessage({ id, ok: false } satisfies SkyReply);
  }
};
