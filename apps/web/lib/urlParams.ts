import { z } from 'zod';

const testSchema = z.enum(['download', 'upload', 'latency']);
const nodeSchema = z.string().regex(/^[a-z0-9-]{1,16}$/);

export interface MeasureUrlParams {
  run: boolean;
  test: 'download' | 'upload' | 'latency' | null;
  node: string | null;
  debug: boolean;
}

export function parseMeasureParams(search: URLSearchParams): MeasureUrlParams {
  const test = testSchema.safeParse(search.get('test'));
  const node = nodeSchema.safeParse(search.get('node'));
  return {
    run: search.get('run') === '1',
    test: test.success ? test.data : null,
    node: node.success ? node.data : null,
    debug: search.get('debug') === '1',
  };
}
