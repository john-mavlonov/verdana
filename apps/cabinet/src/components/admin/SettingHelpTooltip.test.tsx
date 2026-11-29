// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import type { SettingDefinition } from '../../api/adminSettings';
import { SettingHelpTooltip } from './SettingHelpTooltip';

afterEach(cleanup);

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: { name?: string }) =>
      key === 'admin.settings.helpFor' ? `Help for ${values?.name}` : key,
  }),
}));

const setting: SettingDefinition = {
  key: 'MAIN_MENU_MODE',
  name: 'Main Menu Mode',
  category: { key: 'INTERFACE', label: 'Interface' },
  type: 'str',
  is_optional: false,
  current: 'default',
  original: 'default',
  has_override: false,
  read_only: false,
  env_locked: false,
  choices: [
    { label: 'Обычное меню', value: 'default', description: 'Сообщение с кнопками' },
    { label: 'Кабинет', value: 'cabinet', description: 'Переход в Mini App' },
  ],
  hint: {
    description: 'Определяет, что увидит пользователь после команды /start.',
    format: 'default или cabinet',
    example: 'cabinet',
    warning: 'Сначала настройте ссылку Mini App.',
    dependencies: 'MINIAPP_CUSTOM_URL',
  },
};

test('opens accessible help on tap/click without requiring hover', async () => {
  render(<SettingHelpTooltip setting={setting} displayName="Режим меню" />);

  const trigger = screen.getByRole('button', { name: 'Help for Режим меню' });
  expect(trigger.getAttribute('aria-expanded')).toBe('false');

  fireEvent.click(trigger);

  const dialog = await screen.findByRole('dialog');
  expect(dialog).toBeTruthy();
  // Mobile presentation is a bottom sheet with a viewport-safe scroll area,
  // not a hover-only desktop tooltip.
  expect(dialog.className).toContain('!bottom-0');
  expect(dialog.className).toContain('!overscroll-contain');
  expect(dialog.className).toContain('!max-h-[calc(100dvh_-_env(safe-area-inset-top)_-_8px)]');
  expect(screen.getByText('default или cabinet')).toBeTruthy();
  expect(screen.getByText('Переход в Mini App')).toBeTruthy();
  expect(screen.getByText(/Официальная документация/)).toBeTruthy();
});
