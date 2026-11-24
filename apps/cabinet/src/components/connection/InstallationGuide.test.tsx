// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '@/types';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string) => {
      if (key === 'common.back') return 'Назад';
      if (key === 'subscription.devicesSection') return 'Устройства';
      return fallback ?? key;
    },
    i18n: { language: 'ru' },
  }),
}));

vi.mock('@/hooks/useTheme', () => ({ useTheme: () => ({ isLight: false }) }));

import InstallationGuide from './InstallationGuide';

describe('InstallationGuide header content', () => {
  it('renders the devices section after the heading and back button', () => {
    render(
      <InstallationGuide
        appConfig={{ platforms: {} } as AppConfig}
        onOpenDeepLink={vi.fn()}
        isTelegramWebApp={false}
        onGoBack={vi.fn()}
        headerContent={<h3>Мои устройства</h3>}
      />,
    );

    const backButton = screen.getByRole('button', { name: 'Назад' });
    const title = screen.getByRole('heading', { name: 'Устройства' });
    const devicesTitle = screen.getByRole('heading', { name: 'Мои устройства' });

    expect(
      backButton.compareDocumentPosition(devicesTitle) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(title.compareDocumentPosition(devicesTitle) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });
});
