import { describe, expect, it } from 'vitest';
import type { SettingDefinition } from '../../api/adminSettings';
import { isMiniAppSetting, onlyRegularSettings } from './miniAppSettingKeys';
import { findSettingsSection, SETTINGS_TREE, getMappedCategoryKeys } from './constants';

const sample = (key: string, categoryKey: string): SettingDefinition =>
  ({ key, category: { key: categoryKey, label: categoryKey } } as SettingDefinition);

describe('Mini App settings single location', () => {
  it('moves previous scattered controls out of regular settings', () => {
    const settings = [
      sample('MINIAPP_CUSTOM_URL', 'CONNECT_BUTTON'),
      sample('CONNECT_BUTTON_MODE', 'CONNECT_BUTTON'),
      sample('MAIN_MENU_MODE', 'INTERFACE'),
      sample('MENU_BUTTON_WEBAPP_ENABLED', 'MENU'),
      sample('MENU_BUTTON_WEBAPP_URL', 'MENU'),
      sample('CABINET_ENABLED', 'CABINET'),
      sample('CABINET_URL', 'CABINET'),
      sample('MINIAPP_TICKETS_ENABLED', 'MINIAPP'),
      sample('YOOKASSA_ENABLED', 'YOOKASSA'),
    ];
    expect(settings.filter(isMiniAppSetting)).toHaveLength(8);
    expect(onlyRegularSettings(settings).map((setting) => setting.key)).toEqual(['YOOKASSA_ENABLED']);
  });

  it('does not render legacy Mini App navigation tabs or the same keys in Other', () => {
    const tabs = SETTINGS_TREE.groups.flatMap((group) => group.children.map((child) => child.id));
    expect(tabs).not.toContain('iface_miniapp');
    expect(tabs).not.toContain('iface_connect');
    expect(getMappedCategoryKeys().has('MINIAPP')).toBe(true);
    expect(getMappedCategoryKeys().has('CONNECT_BUTTON')).toBe(true);
    expect(findSettingsSection('iface_connect')).toBe('miniapp');
    expect(findSettingsSection('iface_miniapp')).toBe('miniapp');
  });

  it('keeps new Mini App fields in the same editor', () => {
    expect(isMiniAppSetting(sample('MINIAPP_NEW_FEATURE', 'MINIAPP'))).toBe(true);
    expect(isMiniAppSetting(sample('SUBSCRIPTION_MIRROR_LINKS', 'CONNECT_BUTTON'))).toBe(true);
  });
});
