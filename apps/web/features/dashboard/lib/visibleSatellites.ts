import { degreesToRadians, ecfToLookAngles, eciToEcf, gstime, json2satrec, propagate, type OMMJsonObject, type SatRec } from 'satellite.js';

export interface OrbitalElements {
  NORAD_CAT_ID: number[];
  EPOCH: string[];
  MEAN_MOTION: number[];
  ECCENTRICITY: number[];
  INCLINATION: number[];
  RA_OF_ASC_NODE: number[];
  ARG_OF_PERICENTER: number[];
  MEAN_ANOMALY: number[];
  BSTAR: number[];
  MEAN_MOTION_DOT: number[];
  MEAN_MOTION_DDOT: number[];
}

export interface SatelliteCatalog {
  fetchedAt: string;
  minElevationDeg: number;
  elements: OrbitalElements;
}

export interface SkyPlace {
  lat: number;
  lon: number;
}

export interface SkyCount {
  visible: number;
  tracked: number;
}

export interface SkyRequest {
  id: number;
  place: SkyPlace;
  at: number;
}

export type SkyReply =
  | ({ id: number; ok: true; fetchedAt: string; minElevationDeg: number } & SkyCount)
  | { id: number; ok: false };

function ommRecord(elements: OrbitalElements, row: number): OMMJsonObject {
  const at = <T>(column: T[]): T => {
    const value = column[row];
    if (value === undefined) throw new Error(`satellite catalog: row ${row} is incomplete`);
    return value;
  };
  return {
    OBJECT_NAME: '',
    OBJECT_ID: '',
    ELEMENT_SET_NO: 0,
    NORAD_CAT_ID: at(elements.NORAD_CAT_ID),
    EPOCH: at(elements.EPOCH),
    MEAN_MOTION: at(elements.MEAN_MOTION),
    ECCENTRICITY: at(elements.ECCENTRICITY),
    INCLINATION: at(elements.INCLINATION),
    RA_OF_ASC_NODE: at(elements.RA_OF_ASC_NODE),
    ARG_OF_PERICENTER: at(elements.ARG_OF_PERICENTER),
    MEAN_ANOMALY: at(elements.MEAN_ANOMALY),
    BSTAR: at(elements.BSTAR),
    MEAN_MOTION_DOT: at(elements.MEAN_MOTION_DOT),
    MEAN_MOTION_DDOT: at(elements.MEAN_MOTION_DDOT),
  };
}

export function toSatrecs(elements: OrbitalElements): SatRec[] {
  return elements.NORAD_CAT_ID.map((_, row) => json2satrec(ommRecord(elements, row)));
}

export function countVisible(satrecs: SatRec[], place: SkyPlace, at: Date, minElevationDeg: number): SkyCount {
  const observer = { latitude: degreesToRadians(place.lat), longitude: degreesToRadians(place.lon), height: 0 };
  const gmst = gstime(at);
  const floor = degreesToRadians(minElevationDeg);
  let visible = 0;
  let tracked = 0;
  for (const satrec of satrecs) {
    const state = propagate(satrec, at);
    if (!state) continue;
    tracked += 1;
    if (ecfToLookAngles(observer, eciToEcf(state.position, gmst)).elevation >= floor) visible += 1;
  }
  return { visible, tracked };
}
