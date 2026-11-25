import apiClient from './client';
import { adminBroadcastsApi } from './adminBroadcasts';

export type NotificationLanguage = 'ru' | 'en' | 'zh' | 'ua' | 'fa';
export type NotificationButtonAction = 'url' | 'deep_link' | 'mini_app' | 'callback';
export type NotificationMediaType = 'none' | 'photo' | 'video';

export interface NotificationButton {
  text: string;
  action_type: NotificationButtonAction;
  action_value: string;
  icon_custom_emoji_id?: string | null;
}

export interface SystemNotificationLanguageState {
  has_custom: boolean;
  custom_fields: string[];
}

export interface SystemNotificationSetting {
  key: string;
  name: string;
  type: 'boolean' | 'number' | 'string';
  current: boolean | number | string | null;
  default: boolean | number | string | null;
  description: string;
  format: string;
  warning: string;
  dependencies: string;
  read_only: boolean;
  env_locked: boolean;
  is_master: boolean;
}

export interface SystemNotificationItem {
  notification_type: string;
  label: Record<string, string>;
  description: Record<string, string>;
  category: string;
  category_label: Record<string, string>;
  recipient: 'users' | 'admins';
  channels: string[];
  context_vars: string[];
  common_context_vars: string[];
  sample_context: Record<string, string | number | boolean>;
  settings: SystemNotificationSetting[];
  enable_setting_keys: string[];
  enabled_from_settings: boolean | null;
  enabled_source: 'system_settings' | 'override';
  workflow: 'automatic' | 'manual';
  default_text_source: string;
  default_text_available: boolean;
  enabled: boolean;
  enabled_override: boolean | null;
  is_modified: boolean;
  languages: Record<NotificationLanguage, SystemNotificationLanguageState>;
}

export interface SystemNotificationTemplate {
  key: string;
  label: Record<string, string>;
  text: string;
  variables: string[];
}

export interface SystemNotificationDetail extends SystemNotificationItem {
  overrides: Partial<Record<NotificationLanguage, NotificationOverride>>;
  default_templates_by_language: Record<NotificationLanguage, SystemNotificationTemplate[]>;
  default_buttons_by_language: Record<NotificationLanguage, NotificationButton[][]>;
  default_message_note: string;
}

export interface NotificationOverride {
  text?: string | null;
  buttons?: NotificationButton[][] | null;
  media_type?: NotificationMediaType | null;
  media_file_id?: string | null;
}

export interface SystemNotificationListResponse {
  items: SystemNotificationItem[];
  available_languages: NotificationLanguage[];
  summary: { total: number; active: number; disabled: number; modified: number };
}

export interface SystemNotificationPreview {
  notification_type: string;
  language: NotificationLanguage;
  inherited: boolean;
  text: string | null;
  media_type?: NotificationMediaType | null;
  media_file_id?: string | null;
  buttons?: NotificationButton[][] | null;
  sample_context: Record<string, string | number | boolean>;
  default_message_note: string;
}

export const adminSystemNotificationsApi = {
  list: async (): Promise<SystemNotificationListResponse> => {
    const response = await apiClient.get<SystemNotificationListResponse>(
      '/cabinet/admin/system-notifications',
    );
    return response.data;
  },

  get: async (notificationType: string): Promise<SystemNotificationDetail> => {
    const response = await apiClient.get<SystemNotificationDetail>(
      `/cabinet/admin/system-notifications/${encodeURIComponent(notificationType)}`,
    );
    return response.data;
  },

  update: async (
    notificationType: string,
    language: NotificationLanguage,
    data: NotificationOverride,
  ): Promise<void> => {
    await apiClient.patch(
      `/cabinet/admin/system-notifications/${encodeURIComponent(notificationType)}/${language}`,
      data,
    );
  },

  reset: async (notificationType: string, language: NotificationLanguage): Promise<void> => {
    await apiClient.delete(
      `/cabinet/admin/system-notifications/${encodeURIComponent(notificationType)}/${language}`,
    );
  },

  setExistingEnabled: async (
    notificationType: string,
    enabled: boolean | null,
  ): Promise<{ enabled: boolean; enabled_override: null; updated_settings: string[] }> => {
    const response = await apiClient.patch(
      `/cabinet/admin/system-notifications/${encodeURIComponent(notificationType)}/settings-enabled`,
      { enabled },
    );
    return response.data;
  },

  setEnabled: async (
    notificationType: string,
    enabled: boolean | null,
  ): Promise<{ enabled: boolean; enabled_override: boolean | null }> => {
    const response = await apiClient.patch(
      `/cabinet/admin/system-notifications/${encodeURIComponent(notificationType)}/enabled`,
      { enabled },
    );
    return response.data;
  },

  preview: async (
    notificationType: string,
    language: NotificationLanguage,
    data: NotificationOverride,
  ): Promise<SystemNotificationPreview> => {
    const response = await apiClient.post<SystemNotificationPreview>(
      `/cabinet/admin/system-notifications/${encodeURIComponent(notificationType)}/preview`,
      { language, ...data },
    );
    return response.data;
  },

  sendTest: async (
    notificationType: string,
    language: NotificationLanguage,
    data: NotificationOverride,
  ): Promise<{ status: string; sent_to: string; callbacks_suppressed: boolean }> => {
    const response = await apiClient.post(
      `/cabinet/admin/system-notifications/${encodeURIComponent(notificationType)}/test`,
      { language, ...data },
    );
    return response.data;
  },

  uploadMedia: async (
    file: File,
    mediaType: 'photo' | 'video',
  ): Promise<{ media_type: 'photo' | 'video'; file_id: string }> => {
    const result = await adminBroadcastsApi.uploadMedia(file, mediaType);
    return { media_type: mediaType, file_id: result.file_id };
  },
};
