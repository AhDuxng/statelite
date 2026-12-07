import 'server-only';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { CountryList, ProvinceCollection } from './snapshot';

function dataDir(): string {
  return process.env.PUBLIC_DATA_DIR ?? '/srv/public-data';
}

async function readJson<T>(name: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(join(/*turbopackIgnore: true*/ dataDir(), name), 'utf8')) as T;
  } catch {
    return null;
  }
}

export function readProvinces(): Promise<ProvinceCollection | null> {
  return readJson<ProvinceCollection>('provinces.json');
}

export function readCountries(): Promise<CountryList | null> {
  return readJson<CountryList>('countries.json');
}
