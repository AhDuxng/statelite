import { describe, expect, it } from 'vitest';
import en from '@/messages/en.json';
import vi from '@/messages/vi.json';
import { groupLabelKey } from '@/features/result/lib/resultView';

// These texts are looked up by a value from the API, so a search for the key in the code does not find them.
const groups = ['starlink_median', 'purchase_starlink', 'purchase_viettel', 'purchase_fpt'] as const;

describe('texts chosen by an API value', () => {
  it.each(groups)('names the comparison group %s in both languages', (group) => {
    const key = groupLabelKey(group);
    expect(vi.compare).toHaveProperty(key);
    expect(en.compare).toHaveProperty(key);
  });
});
