// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import type { SettingDefinition } from '../../api/adminSettings';
import { SettingHelpTooltip } from './SettingHelpTooltip';
import { TooltipProvider } from '../primitives/Tooltip';

afterEach(cleanup);

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: { name?: string }) =>
      key === 'admin.settings.helpFor' ? `Help for ${values?.name}` : key,
  }),
}));

const setting: SettingDefinition = {
  key: 'SUPPORT_MENU_ENABLED',
  name: 'Support Menu Enabled',
  category: { key: 'SUPPORT', label: 'Support' },
  type: 'bool',
  is_optional: false,
  current: true,
  original: false,
  has_override: false,
  read_only: false,
  env_locked: false,
  choices: [],
  hint: {
    description: 'Shows or hides the support menu.',
    format: 'Boolean value.',
    example: 'true',
    warning: 'Use a supported value.',
  },
};

test('opens accessible setting help with details and examples', async () => {
  render(
    <TooltipProvider>
      <SettingHelpTooltip setting={setting} displayName="Support menu" />
    </TooltipProvider>,
  );

  const trigger = screen.getByRole('button', { name: 'Help for Support menu' });
  fireEvent.focus(trigger);

  expect(await screen.findByText('Shows or hides the support menu.')).toBeTruthy();
  expect(screen.getByText('Boolean value.')).toBeTruthy();
  expect(screen.getByText('true')).toBeTruthy();
  expect(screen.getByText('Use a supported value.')).toBeTruthy();
});
