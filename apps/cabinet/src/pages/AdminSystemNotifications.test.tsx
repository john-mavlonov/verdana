// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SystemNotificationDetail } from '@/api/adminSystemNotifications';

const mocks = vi.hoisted(() => ({
  detail: null as unknown,
  list: vi.fn(),
  get: vi.fn(),
  update: vi.fn(),
  reset: vi.fn(),
  setEnabled: vi.fn(),
  setExistingEnabled: vi.fn(),
  preview: vi.fn(),
  sendTest: vi.fn(),
  uploadMedia: vi.fn(),
  updateSetting: vi.fn(),
  confirm: vi.fn(),
  notifySuccess: vi.fn(),
  notifyError: vi.fn(),
}));

vi.mock('@/api/adminSystemNotifications', () => ({
  adminSystemNotificationsApi: {
    list: mocks.list,
    get: mocks.get,
    update: mocks.update,
    reset: mocks.reset,
    setEnabled: mocks.setEnabled,
    setExistingEnabled: mocks.setExistingEnabled,
    preview: mocks.preview,
    sendTest: mocks.sendTest,
    uploadMedia: mocks.uploadMedia,
  },
}));

vi.mock('@/api/adminSettings', () => ({
  adminSettingsApi: { updateSetting: mocks.updateSetting },
}));

vi.mock('@/platform', () => ({
  useNotify: () => ({ success: mocks.notifySuccess, error: mocks.notifyError }),
}));

vi.mock('../platform/hooks/useNativeDialog', () => ({
  useNativeDialog: () => ({ confirm: mocks.confirm }),
}));

vi.mock('../components/admin', () => ({ AdminBackButton: () => null }));

vi.mock('../components/admin/TelegramMessageEditor', async () => {
  const React = await import('react');
  return {
    TelegramMessageEditor: React.forwardRef<
      { insertHtml: (html: string) => void },
      {
        value: string;
        onChange: (value: string) => void;
        textareaRef: React.RefObject<HTMLTextAreaElement | null>;
      }
    >((props, ref) => {
      React.useImperativeHandle(
        ref,
        () => ({ insertHtml: (html) => props.onChange(`${props.value}${html}`) }),
        [props.onChange, props.value],
      );
      return React.createElement('textarea', {
        'aria-label': 'Текст сообщения',
        ref: props.textareaRef,
        value: props.value,
        onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) =>
          props.onChange(event.target.value),
      });
    }),
  };
});

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallbackOrOptions?: unknown, maybeOptions?: Record<string, unknown>) => {
      const fallback = typeof fallbackOrOptions === 'string' ? fallbackOrOptions : key;
      const options =
        typeof fallbackOrOptions === 'object' && fallbackOrOptions !== null
          ? (fallbackOrOptions as Record<string, unknown>)
          : maybeOptions;
      return fallback.replace(/{{(\w+)}}/g, (_match, name: string) =>
        String(options?.[name] ?? ''),
      );
    },
    i18n: { language: 'ru', changeLanguage: () => Promise.resolve() },
  }),
  Trans: ({ children }: { children?: unknown }) => children ?? null,
  initReactI18next: { type: '3rdParty', init: () => {} },
}));

import AdminSystemNotifications from './AdminSystemNotifications';

const languages = ['ru', 'en', 'zh', 'ua', 'fa'] as const;
const template = {
  key: 'EXPIRING_NOTICE',
  label: { ru: 'Напоминание' },
  text: 'Здравствуйте, {name}!',
  variables: ['name'],
};
const defaultButton = {
  text: 'Продлить подписку',
  action_type: 'url' as const,
  action_value: 'https://example.com/renew',
};

function makeDetail(overrides: Partial<SystemNotificationDetail> = {}): SystemNotificationDetail {
  return {
    notification_type: 'webhook_sub_expiring',
    label: { ru: 'Истечение подписки' },
    description: { ru: 'Уведомление об истечении подписки' },
    category: 'subscriptions',
    category_label: { ru: 'Подписки' },
    recipient: 'users',
    channels: ['telegram'],
    context_vars: ['name'],
    common_context_vars: ['name'],
    sample_context: { name: 'Алексей' },
    settings: [],
    enable_setting_keys: [],
    enabled_from_settings: null,
    enabled_source: 'override',
    workflow: 'automatic',
    default_text_source: 'localized-default',
    default_text_available: true,
    enabled: true,
    enabled_override: null,
    is_modified: false,
    languages: {
      ru: { has_custom: false, custom_fields: [] },
      en: { has_custom: false, custom_fields: [] },
      zh: { has_custom: false, custom_fields: [] },
      ua: { has_custom: false, custom_fields: [] },
      fa: { has_custom: false, custom_fields: [] },
    },
    overrides: {},
    default_templates_by_language: {
      ru: [template],
      en: [],
      zh: [],
      ua: [],
      fa: [],
    },
    default_buttons_by_language: {
      ru: [[defaultButton]],
      en: [],
      zh: [],
      ua: [],
      fa: [],
    },
    default_message_note: 'Используется шаблон обработчика.',
    ...overrides,
  };
}

function renderEditor() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const view = render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/admin/system-notifications/webhook_sub_expiring']}>
        <Routes>
          <Route
            path="/admin/system-notifications/:type"
            element={<AdminSystemNotifications />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return view;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.detail = makeDetail();
  mocks.get.mockImplementation(() => Promise.resolve(mocks.detail));
  mocks.list.mockResolvedValue({
    items: [],
    available_languages: languages,
    summary: { total: 0, active: 0, disabled: 0, modified: 0 },
  });
  mocks.update.mockResolvedValue(undefined);
  mocks.reset.mockResolvedValue(undefined);
  mocks.setEnabled.mockResolvedValue({ enabled: true, enabled_override: true });
  mocks.setExistingEnabled.mockResolvedValue({ enabled: true, enabled_override: null, updated_settings: [] });
  mocks.preview.mockResolvedValue({
    notification_type: 'webhook_sub_expiring',
    language: 'ru',
    inherited: false,
    text: 'Здравствуйте, Алексей!',
    buttons: [[defaultButton]],
    sample_context: { name: 'Алексей' },
    default_message_note: 'Предпросмотр готов.',
  });
  mocks.sendTest.mockResolvedValue({ status: 'sent', sent_to: '123', callbacks_suppressed: true });
  mocks.uploadMedia.mockResolvedValue({ media_type: 'photo', file_id: 'telegram-file-123' });
  mocks.updateSetting.mockResolvedValue({});
  mocks.confirm.mockResolvedValue(true);
});

afterEach(() => cleanup());

describe('редактор системных уведомлений', () => {
  it('показывает реальные штатные тексты, клавиатуру и разрешённые переменные', async () => {
    renderEditor();

    expect(await screen.findByText('Штатные варианты сообщения')).toBeTruthy();
    expect(screen.getByText('Использовать этот текст')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Кнопки' }));
    expect(screen.getByText('Штатная клавиатура')).toBeTruthy();
    expect(screen.getByText('Продлить подписку')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Переменные' }));
    expect(screen.getByRole('button', { name: '{name}' })).toBeTruthy();
  });

  it('открывает premium emoji вставку и загружает выбранное медиа', async () => {
    const view = renderEditor();
    await screen.findByText('Штатные варианты сообщения');

    fireEvent.click(screen.getByRole('button', { name: 'Использовать этот текст' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Telegram Emoji' }));

    const insertButton = screen.getByRole('button', { name: 'Вставить' }) as HTMLButtonElement;
    expect(insertButton.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('ID эмодзи'), {
      target: { value: '5368324170671202286' },
    });
    expect(insertButton.disabled).toBe(false);
    fireEvent.click(insertButton);
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.change(screen.getByRole('combobox', { name: 'Тип медиа' }), {
      target: { value: 'photo' },
    });
    const fileInput = view.container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['image'], 'notice.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => expect(mocks.uploadMedia).toHaveBeenCalledWith(file, 'photo'));
    expect(await screen.findByText('file_id: telegram-file-123')).toBeTruthy();
  });

  it('рендерит preview, отправляет тест через API и позволяет сбросить override', async () => {
    mocks.detail = makeDetail({ overrides: { ru: { text: 'Свой текст {name}' } } });
    const view = renderEditor();
    await screen.findByText('Штатные варианты сообщения');
    await screen.findByRole('textbox', { name: 'Текст сообщения' });

    fireEvent.click(screen.getByRole('tab', { name: 'Предпросмотр' }));
    fireEvent.click(screen.getByRole('button', { name: 'Обновить просмотр' }));
    await waitFor(() => expect(mocks.preview).toHaveBeenCalled());
    expect(screen.getByText('Telegram · сообщение')).toBeTruthy();
    const previewFrame = await screen.findByTitle('Telegram preview');
    expect(previewFrame.getAttribute('srcdoc')).toContain('Здравствуйте, Алексей!');

    fireEvent.click(screen.getByRole('button', { name: 'Отправить тест вам' }));
    await waitFor(() => expect(mocks.sendTest).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: 'Восстановить стандартное' }));
    await waitFor(() => expect(mocks.reset).toHaveBeenCalledWith('webhook_sub_expiring', 'ru'));
    expect(view.container).toBeTruthy();
  });
});
