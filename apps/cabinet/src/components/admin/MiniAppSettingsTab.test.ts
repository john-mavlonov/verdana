import { describe, expect, it } from 'vitest';
import type { SettingDefinition } from '../../api/adminSettings';
import { evaluateMiniAppSettings, validMiniAppHttpsUrl } from './MiniAppSettingsTab';

const setting = (key: string, current: unknown) =>
  ({ key, current } as SettingDefinition);

describe('Mini App settings diagnostics', () => {
  it('accepts a valid HTTPS URL but rejects missing and invalid URLs', () => {
    expect(validMiniAppHttpsUrl('https://example.com/cabinet')).toBe(true);
    expect(validMiniAppHttpsUrl('')).toBe(false);
    expect(validMiniAppHttpsUrl('http://example.com')).toBe(false);
    expect(validMiniAppHttpsUrl('https://')).toBe(false);
    expect(validMiniAppHttpsUrl('https://example.com/path with space')).toBe(false);
  });

  it('does not confuse subscription Mini App and the custom Mini App', () => {
    const status = evaluateMiniAppSettings([
      setting('MAIN_MENU_MODE', 'default'),
      setting('CONNECT_BUTTON_MODE', 'miniapp_subscription'),
      setting('MINIAPP_CUSTOM_URL', 'https://example.com/cabinet'),
      setting('MENU_BUTTON_WEBAPP_ENABLED', false),
    ]);
    expect(status.main.state).toBe('inactive');
    expect(status.connect.state).toBe('inactive');
    expect(status.connect.detail).toContain('подписки');
  });

  it('flags enabled modes without a valid URL', () => {
    const status = evaluateMiniAppSettings([
      setting('MAIN_MENU_MODE', 'cabinet'),
      setting('CONNECT_BUTTON_MODE', 'miniapp_custom'),
      setting('MENU_BUTTON_WEBAPP_ENABLED', true),
      setting('MINIAPP_CUSTOM_URL', ''),
      setting('MENU_BUTTON_WEBAPP_URL', ''),
    ]);
    expect(status.main.state).toBe('error');
    expect(status.connect.state).toBe('error');
    expect(status.telegramMenu.state).toBe('error');
  });

  it('enables all configured launch methods with a valid URL', () => {
    const status = evaluateMiniAppSettings([
      setting('MAIN_MENU_MODE', 'cabinet'),
      setting('CONNECT_BUTTON_MODE', 'miniapp_custom'),
      setting('MENU_BUTTON_WEBAPP_ENABLED', true),
      setting('MINIAPP_CUSTOM_URL', 'https://example.com/cabinet'),
      setting('MENU_BUTTON_WEBAPP_URL', ''),
    ]);
    expect(status.main.state).toBe('active');
    expect(status.connect.state).toBe('active');
    expect(status.telegramMenu.state).toBe('active');
  });
});
