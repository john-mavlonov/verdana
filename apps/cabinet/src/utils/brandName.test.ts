import { describe, expect, it, vi } from 'vitest';
import {
  BRAND_FONT_OPTIONS,
  GOOGLE_BRAND_FONT_FAMILIES,
  getBrandFontStack,
  loadBrandFont,
  parseBrandName,
  stripBrandNameMarkup,
} from './brandName';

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

  it('handles missing branding names without throwing', () => {
    expect(parseBrandName(undefined)).toEqual([{ text: '', color: undefined }]);
    expect(stripBrandNameMarkup(undefined)).toBe('');
  });

  it('provides a loaded font stack for saved choices', () => {
    expect(getBrandFontStack('Inter')).toBe('Inter, sans-serif');
    expect(getBrandFontStack('unknown-family')).toBeUndefined();
  });

  it('offers 100 unique display-focused Google Fonts and keeps saved legacy choices working', () => {
    expect(GOOGLE_BRAND_FONT_FAMILIES).toHaveLength(100);
    expect(new Set(GOOGLE_BRAND_FONT_FAMILIES).size).toBe(100);
    expect(BRAND_FONT_OPTIONS.some((font) => font.value === 'Anton')).toBe(true);
    expect(BRAND_FONT_OPTIONS.some((font) => font.value === 'Bungee')).toBe(true);
    expect(BRAND_FONT_OPTIONS.some((font) => font.value === 'Inter')).toBe(false);
    expect(getBrandFontStack('Space Grotesk')).toBe('"Space Grotesk", sans-serif');
  });

  it('loads only the selected Google Font stylesheet once', () => {
    const links = new Map<
      string,
      { id: string; rel: string; href: string; crossOrigin: string | null }
    >();
    const fakeDocument = {
      getElementById: (id: string) => links.get(id) ?? null,
      createElement: () => ({ id: '', rel: '', href: '', crossOrigin: null as string | null }),
      head: {
        append: (link: { id: string; rel: string; href: string; crossOrigin: string | null }) => {
          links.set(link.id, link);
        },
      },
    };
    vi.stubGlobal('document', fakeDocument);

    try {
      loadBrandFont('Space Grotesk');
      loadBrandFont('Space Grotesk');

      const link = links.get('cabinet-brand-font-space-grotesk');
      expect(link?.href).toContain('family=Space+Grotesk');
      expect(links.size).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
