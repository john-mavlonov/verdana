import apiClient from '@/api/client';

interface PaymentMethodImageProps {
  src: string;
  color?: string | null;
  className?: string;
}

function normalizeIconSource(src: string): string | null {
  if (src.startsWith('/') && !src.startsWith('//')) {
    try {
      const url = new URL(src, 'https://cabinet.invalid');
      return `${url.pathname}${url.search}${url.hash}`;
    } catch {
      return null;
    }
  }

  try {
    const url = new URL(src);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

export default function PaymentMethodImage({
  src,
  color,
  className = 'h-6 w-6',
}: PaymentMethodImageProps) {
  const safeSource = normalizeIconSource(src);
  if (!safeSource) return null;
  const imageSource =
    safeSource.startsWith('/uploads/') || safeSource.startsWith('/cabinet/uploads/')
      ? apiClient.getUri({ url: safeSource })
      : safeSource;

  if (color && /^#[\da-f]{6}$/i.test(color)) {
    const mask = `url("${imageSource}")`;
    return (
      <span
        aria-hidden="true"
        className={className}
        style={{
          backgroundColor: color,
          maskImage: mask,
          maskPosition: 'center',
          maskRepeat: 'no-repeat',
          maskSize: 'contain',
          WebkitMaskImage: mask,
          WebkitMaskPosition: 'center',
          WebkitMaskRepeat: 'no-repeat',
          WebkitMaskSize: 'contain',
        }}
      />
    );
  }

  return <img src={imageSource} alt="" className={className} />;
}
