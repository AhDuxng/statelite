import { describe, expect, it } from 'vitest';
import { flagKeys, groupLabelKey, provinceName } from '@/features/result/lib/resultView';

describe('resultView', () => {
  it('maps API flags and group keys to message keys', () => {
    expect(flagKeys(['few_streams', 'tab_hidden', 'partial'])).toEqual(['fewStreams', 'tabHidden', 'partial']);
    expect(groupLabelKey('purchase_viettel')).toBe('purchaseViettel');
  });

  it('picks the province name for the locale', () => {
    expect(provinceName({ provinceNameVi: 'Hà Nội', provinceNameEn: 'Hanoi' }, 'en')).toBe('Hanoi');
    expect(provinceName({ provinceNameVi: 'Hà Nội', provinceNameEn: null }, 'en')).toBe('Hà Nội');
    expect(provinceName({ provinceNameVi: null, provinceNameEn: null }, 'vi')).toBeNull();
  });
});
