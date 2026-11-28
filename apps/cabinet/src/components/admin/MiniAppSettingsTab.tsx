import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { adminSettingsApi, type SettingDefinition } from '../../api/adminSettings';
import { SettingsTableRow } from './SettingsTableRow';

interface MiniAppSettingsTabProps {
  settings: SettingDefinition[];
  isFavorite: (key: string) => boolean;
  toggleFavorite: (key: string) => void;
}

/** A local syntax check, not a network reachability or TLS certificate check. */
export function validMiniAppHttpsUrl(value: unknown): boolean {
  if (typeof value !== 'string' || !value.trim() || /\s/.test(value)) return false;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' && Boolean(url.hostname) && !url.username && !url.password && url.port !== '0';
  } catch {
    return false;
  }
}

type MiniAppStatus = 'active' | 'inactive' | 'error';

export function evaluateMiniAppSettings(settings: SettingDefinition[]) {
  const values = new Map(settings.map((setting) => [setting.key, setting.current]));
  const get = (key: string) => values.get(key);
  const customUrl = get('MINIAPP_CUSTOM_URL');
  const menuUrl = get('MENU_BUTTON_WEBAPP_URL') || customUrl;
  const connectMode = get('CONNECT_BUTTON_MODE');
  const mainMode = get('MAIN_MENU_MODE');
  const menuEnabled = get('MENU_BUTTON_WEBAPP_ENABLED') === true || get('MENU_BUTTON_WEBAPP_ENABLED') === 'true';
  const urlReady = validMiniAppHttpsUrl(customUrl);
  const menuReady = validMiniAppHttpsUrl(menuUrl);

  return {
    customUrl: urlReady ? String(customUrl).trim() : null,
    main: {
      state: mainMode === 'cabinet' ? (urlReady ? 'active' : 'error') : 'inactive',
      detail: mainMode === 'cabinet'
        ? (urlReady ? 'Режим кабинета включён' : 'Для режима кабинета необходим MINIAPP_CUSTOM_URL (HTTPS)')
        : 'Обычное меню бота (MAIN_MENU_MODE=default)',
    },
    connect: {
      state: connectMode === 'miniapp_custom' ? (urlReady ? 'active' : 'error') : 'inactive',
      detail: connectMode === 'miniapp_custom'
        ? (urlReady ? 'Кнопка «Подключиться» открывает Mini App' : 'Отсутствует HTTPS-ссылка для кнопки')
        : connectMode === 'miniapp_subscription'
          ? 'Кнопка открывает Mini App страницы подписки, а не MINIAPP_CUSTOM_URL'
          : 'Используется другой режим кнопки: ' + String(connectMode ?? 'не задан'),
    },
    telegramMenu: {
      state: menuEnabled ? (menuReady ? 'active' : 'error') : 'inactive',
      detail: menuEnabled
        ? (menuReady ? 'Кнопка меню Telegram включена' : 'Для кнопки меню необходим HTTPS-адрес')
        : 'Кнопка меню Telegram выключена',
    },
  } satisfies {
    customUrl: string | null;
    main: { state: MiniAppStatus; detail: string };
    connect: { state: MiniAppStatus; detail: string };
    telegramMenu: { state: MiniAppStatus; detail: string };
  };
}

const SECTIONS: { title: string; caption: string; keys: string[] }[] = [
  {
    title: 'Главное меню бота',
    caption: 'Сначала укажи HTTPS-ссылку, затем переключи MAIN_MENU_MODE на cabinet.',
    keys: ['MINIAPP_CUSTOM_URL', 'MAIN_MENU_MODE', 'MINIAPP_PURCHASE_URL'],
  },
  {
    title: 'Кнопка «Подключиться»',
    caption: 'miniapp_custom открывает заданную выше ссылку; miniapp_subscription открывает страницу подписки.',
    keys: ['CONNECT_BUTTON_MODE', 'SUBSCRIPTION_MIRROR_LINKS'],
  },
  {
    title: 'Кнопка меню Telegram',
    caption: 'Нижняя кнопка Telegram. Пустой MENU_BUTTON_WEBAPP_URL использует MINIAPP_CUSTOM_URL.',
    keys: ['MENU_BUTTON_WEBAPP_ENABLED', 'MENU_BUTTON_WEBAPP_URL', 'MENU_BUTTON_WEBAPP_TEXT'],
  },
  {
    title: 'Дополнительные параметры',
    caption: 'Для открытия Mini App из группового чата короткое имя должно быть зарегистрировано через BotFather.',
    keys: ['MINIAPP_APP_SHORT_NAME', 'MINIAPP_STATIC_PATH', 'CABINET_ENABLED'],
  },
];

export function MiniAppSettingsTab({ settings, isFavorite, toggleFavorite }: MiniAppSettingsTabProps) {
  const { t, i18n } = useTranslation();
  const client = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const statuses = evaluateMiniAppSettings(settings);
  const russian = i18n.language.toLowerCase().startsWith('ru');

  const save = useMutation({
    mutationFn: ({ key, value }: { key: string; value: string }) => adminSettingsApi.updateSetting(key, value),
    onSuccess: () => {
      setError(null);
      void client.invalidateQueries({ queryKey: ['admin-settings'] });
    },
    onError: (reason: unknown) => {
      const detail = (reason as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : (russian ? 'Не удалось сохранить настройку.' : 'Failed to save setting.'));
    },
  });
  const reset = useMutation({
    mutationFn: (key: string) => adminSettingsApi.resetSetting(key),
    onSuccess: () => {
      setError(null);
      void client.invalidateQueries({ queryKey: ['admin-settings'] });
    },
    onError: (reason: unknown) => {
      const detail = (reason as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : (russian ? 'Не удалось сбросить настройку.' : 'Failed to reset setting.'));
    },
  });

  const cards = [
    { title: russian ? 'Главное меню' : 'Main menu', ...statuses.main },
    { title: russian ? 'Кнопка подключения' : 'Connect button', ...statuses.connect },
    { title: russian ? 'Кнопка Telegram' : 'Telegram menu button', ...statuses.telegramMenu },
  ];

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-dark-700/50 bg-dark-800/40 p-4 sm:p-5">
        <h3 className="text-base font-semibold text-dark-100">Telegram Mini App</h3>
        <p className="mt-1 text-sm text-dark-400">
          {russian
            ? 'Здесь собраны все настройки открытия Mini App. Изменения сохраняются в PostgreSQL, а не в .env.'
            : 'All Mini App launch settings in one place. Changes are saved to PostgreSQL, not .env.'}
        </p>
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          {cards.map((card) => (
            <div key={card.title} className="rounded-xl border border-dark-700/60 bg-dark-900/40 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-dark-200">{card.title}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    card.state === 'active'
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : card.state === 'error'
                        ? 'bg-red-500/15 text-red-400'
                        : 'bg-dark-600/40 text-dark-400'
                  }`}
                >
                  {card.state === 'active' ? (russian ? 'Включено' : 'Enabled') :
                    card.state === 'error' ? (russian ? 'Ошибка' : 'Problem') :
                      (russian ? 'Выключено' : 'Disabled')}
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-dark-400">{card.detail}</p>
            </div>
          ))}
        </div>
        {statuses.customUrl && (
          <a
            href={statuses.customUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-flex rounded-lg border border-dark-600 px-3 py-2 text-xs text-dark-200 hover:border-dark-500"
          >
            {russian ? 'Открыть указанный URL ↗' : 'Open configured URL ↗'}
          </a>
        )}
        <p className="mt-3 text-xs text-dark-500">
          {russian
            ? 'Диагностика проверяет сохранённые значения и формат HTTPS. Доступность сайта и TLS-сертификат не проверяются. После изменения режима бот может применить его в течение 60 секунд.'
            : 'Diagnostic checks saved values and HTTPS syntax, not server availability or TLS. Bot changes can take up to 60 seconds.'}
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      {SECTIONS.map((section) => {
        const members = section.keys
          .map((key) => settings.find((setting) => setting.key === key))
          .filter((setting): setting is SettingDefinition => setting !== undefined);
        if (!members.length) return null;
        return (
          <section key={section.title} className="overflow-hidden rounded-xl border border-dark-700/50">
            <div className="border-b border-dark-700/40 bg-dark-800/50 px-4 py-3">
              <h3 className="text-sm font-semibold text-dark-100">{section.title}</h3>
              <p className="mt-1 text-xs text-dark-400">{section.caption}</p>
            </div>
            {members.map((setting, index) => (
              <SettingsTableRow
                key={setting.key}
                setting={setting}
                isFavorite={isFavorite(setting.key)}
                onToggleFavorite={() => toggleFavorite(setting.key)}
                onUpdate={(value) => save.mutate({ key: setting.key, value })}
                onReset={() => reset.mutate(setting.key)}
                isUpdating={save.isPending}
                isResetting={reset.isPending}
                isLast={index === members.length - 1}
              />
            ))}
          </section>
        );
      })}
      <p className="text-xs text-dark-500">
        {russian
          ? 'Остальные параметры остаются доступны через стандартные разделы настроек.'
          : 'All settings remain available in the standard settings sections.'}
      </p>
    </div>
  );
}
