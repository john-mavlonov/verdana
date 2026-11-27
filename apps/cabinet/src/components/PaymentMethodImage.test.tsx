// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import PaymentMethodImage from './PaymentMethodImage';

describe('PaymentMethodImage', () => {
  it('renders a monochrome mask when a custom color is selected', () => {
    const { container } = render(
      <PaymentMethodImage src="/uploads/payment-icons/example.svg" color="#123456" />,
    );
    const icon = container.querySelector('span');

    expect(icon).not.toBeNull();
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
    expect(icon?.style.backgroundColor).toBe('rgb(18, 52, 86)');
    expect(icon?.style.maskImage).toContain('/uploads/payment-icons/example.svg');
  });

  it('keeps the original multicolor icon when no color is set', () => {
    const { container } = render(<PaymentMethodImage src="https://cdn.example.com/icon.svg" />);

    expect(container.querySelector('img')?.getAttribute('src')).toBe(
      'https://cdn.example.com/icon.svg',
    );
  });

  it('rejects unsafe or protocol-relative icon URLs', () => {
    const unsafe = render(<PaymentMethodImage src="javascript:alert(1)" />);
    const protocolRelative = render(<PaymentMethodImage src="//evil.example/icon.svg" />);

    expect(unsafe.container.firstChild).toBeNull();
    expect(protocolRelative.container.firstChild).toBeNull();
  });
});
