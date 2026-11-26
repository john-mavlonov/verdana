import { useEffect, type CSSProperties } from 'react';
import { getBrandFontStack, loadBrandFont, parseBrandName } from '@/utils/brandName';

interface BrandNameProps {
  name: string;
  fontFamily?: string;
  className?: string;
}

export function BrandName({ name, fontFamily, className }: BrandNameProps) {
  useEffect(() => loadBrandFont(fontFamily), [fontFamily]);
  const fontStack = getBrandFontStack(fontFamily);
  const style: CSSProperties | undefined = fontStack ? { fontFamily: fontStack } : undefined;

  return (
    <span className={className} style={style}>
      {parseBrandName(name).map((segment, index) =>
        segment.color ? (
          <span key={`${index}-${segment.text}`} style={{ color: segment.color }}>
            {segment.text}
          </span>
        ) : (
          <span key={`${index}-${segment.text}`}>{segment.text}</span>
        ),
      )}
    </span>
  );
}
