import type { SettingDefinition } from '../../api/adminSettings';

/**
 * A single owner for Mini App / Telegram launch controls in the admin UI.
 * Keep the settings in the API and PostgreSQL; only their old UI locations
 * are removed. New MINIAPP_* fields automatically join the unified panel.
 */
export function isMiniAppSetting(setting: Pick<SettingDefinition, 'key' | 'category'>): boolean {
  return (
    setting.category.key === 'MINIAPP' ||
    setting.category.key === 'CONNECT_BUTTON' ||
    setting.key === 'MAIN_MENU_MODE' ||
    setting.key.startsWith('MENU_BUTTON_WEBAPP_') ||
    setting.key === 'CABINET_REMNA_SUB_CONFIG' ||
    setting.key === 'CABINET_ENABLED' ||
    setting.key === 'CABINET_URL'
  );
}

export function onlyRegularSettings(settings: SettingDefinition[]): SettingDefinition[] {
  return settings.filter((setting) => !isMiniAppSetting(setting));
}
