import { describe, expect, it } from 'vitest';
import { getBrandFontStack, parseBrandName, stripBrandNameMarkup } from './brandName';

describe('brand name formatting', () => {
  it('parses CSS hex and named colors into separate text segments', () => {
    expect(parseBrandName('{#B8F2E6}Re{#FFA69E}mna{cyan}wave')).toEqual([
      { text: 'Re', color: '#B8F2E6' },
      { text: 'mna', color: '#FFA69E' },
      { text: 'wave', color: 'cyan' },
    ]);
  });

  it('keeps ordinary names and invalid color markers as visible text', () => {
    expect(parseBrandName('Bedolaga')).toEqual([{ text: 'Bedolaga', color: undefined }]);
    expect(stripBrandNameMarkup('Bedolaga')).toBe('Bedolaga');
    expect(stripBrandNameMarkup('{not-a-color}name')).toBe('{not-a-color}name');
  });

  it('strips color markers for document metadata', () => {
    expect(stripBrandNameMarkup('{red}Bedo{#123456}laga')).toBe('Bedolaga');
  });

  it('provides a loaded font stack for saved choices', () => {
    expect(getBrandFontStack('Inter')).toBe('Inter, sans-serif');
    expect(getBrandFontStack('unknown-family')).toBeUndefined();
  });
});
