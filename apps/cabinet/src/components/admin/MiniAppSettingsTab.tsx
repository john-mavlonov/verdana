import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { adminSettingsApi, type SettingDefinition } from '../../api/adminSettings';
import { SettingsTableRow } from './SettingsTableRow';
import { isMiniAppSetting } from './miniAppSettingKeys';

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
    keys: [
      'MINIAPP_APP_SHORT_NAME',
      'MINIAPP_STATIC_PATH',
      'CABINET_REMNA_SUB_CONFIG',
      'MINIAPP_TICKETS_ENABLED',
      'MINIAPP_SUPPORT_TYPE',
      'MINIAPP_SUPPORT_URL',
      'MINIAPP_SERVICE_NAME_RU',
      'MINIAPP_SERVICE_NAME_EN',
      'MINIAPP_SERVICE_DESCRIPTION_RU',
      'MINIAPP_SERVICE_DESCRIPTION_EN',
      'CABINET_ENABLED',
      'CABINET_URL',
    ],
  },
];

export function MiniAppSettingsTab({ settings, isFavorite, toggleFavorite }: MiniAppSettingsTabProps) {
  const { i18n } = useTranslation();
  const client = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [networkRequested, setNetworkRequested] = useState(false);
  const network = useQuery({
    queryKey: ['miniapp-network-diagnostics'],
    queryFn: adminSettingsApi.diagnoseMiniApp,
    enabled: networkRequested,
    retry: false,
    staleTime: 0,
  });
  const configReport = useQuery({
    queryKey: ['settings-config-diagnostics'],
    queryFn: adminSettingsApi.diagnoseConfig,
    retry: false,
  });
  const statuses = evaluateMiniAppSettings(settings);
  const knownKeys = new Set(SECTIONS.flatMap((section) => section.keys));
  const additionalSettings = settings.filter(
    (setting) => isMiniAppSetting(setting) && !knownKeys.has(setting.key),
  );
  const russian = i18n.language.toLowerCase().startsWith('ru');

  const save = useMutation({
    mutationFn: ({ key, value }: { key: string; value: string }) => adminSettingsApi.updateSetting(key, value),
    onSuccess: () => {
      setError(null);
      void client.invalidateQueries({ queryKey: ['admin-settings'] });
      void client.invalidateQueries({ queryKey: ['settings-config-diagnostics'] });
      if (networkRequested) void client.invalidateQueries({ queryKey: ['miniapp-network-diagnostics'] });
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
      void client.invalidateQueries({ queryKey: ['settings-config-diagnostics'] });
      if (networkRequested) void client.invalidateQueries({ queryKey: ['miniapp-network-diagnostics'] });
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
        <div className="mt-4 rounded-xl border border-accent-500/20 bg-accent-500/5 p-3 sm:p-4">
          <h4 className="text-sm font-semibold text-dark-100">
            {russian ? 'Как включить Mini App за 3 шага' : 'Set up Mini App in 3 steps'}
          </h4>
          <ol className="mt-2 space-y-2 text-sm leading-6 text-dark-300">
            <li><strong className="text-accent-400">1.</strong> {russian
              ? 'Укажи рабочий адрес сайта в MINIAPP_CUSTOM_URL — с https://. Сохрани значение.'
              : 'Save your publicly reachable HTTPS website in MINIAPP_CUSTOM_URL.'}</li>
            <li><strong className="text-accent-400">2.</strong> {russian
              ? 'Для кабинета в главном меню выбери MAIN_MENU_MODE = cabinet. Для кнопки подключения — CONNECT_BUTTON_MODE = miniapp_custom.'
              : 'Set MAIN_MENU_MODE to cabinet and/or CONNECT_BUTTON_MODE to miniapp_custom.'}</li>
            <li><strong className="text-accent-400">3.</strong> {russian
              ? 'Нажми «Проверить работоспособность», затем отправь боту /start заново. Старые сообщения не меняются сами.'
              : 'Run the health check and send /start again; existing bot messages do not update automatically.'}</li>
          </ol>
          <a href="https://core.telegram.org/bots/webapps" target="_blank" rel="noopener noreferrer"
            className="mt-3 inline-flex text-xs font-medium text-accent-400 hover:underline">
            {russian ? 'Официальная инструкция Telegram Mini Apps ↗' : 'Official Telegram Mini Apps guide ↗'}
          </a>
        </div>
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
            ? 'Индикаторы выше проверяют настройки; состояние внешнего сайта проверяется отдельно. Новые значения доставляются боту через Redis, резервная проверка — раз в 60 секунд.'
            : 'The indicators above check settings; public website reachability is checked separately. Redis delivers updates, with a 60-second fallback.'}
        </p>
      </div>

      <section className="rounded-2xl border border-dark-700/50 bg-dark-800/40 p-4 sm:p-5">
        <h3 className="text-sm font-semibold text-dark-100">
          {russian ? 'Проверка Mini App с сервера' : 'Server-side Mini App check'}
        </h3>
        <p className="mt-1 text-xs text-dark-400">
          {russian
            ? 'Проверяет публичный DNS, HTTPS и сертификат TLS, HTML-страницу, API /api/health и наличие маршрута авторизации. Не входит в Telegram от имени пользователя.'
            : 'Checks public DNS, HTTPS/TLS, HTML, API health and the authentication route. Does not perform a Telegram user login.'}
        </p>
        <button
          type="button"
          className="mt-3 rounded-lg bg-accent-500/15 px-3 py-2 text-sm text-accent-400 hover:bg-accent-500/25 disabled:opacity-50"
          disabled={network.isFetching}
          onClick={() => {
            if (!networkRequested) setNetworkRequested(true);
            else void network.refetch();
          }}
        >
          {network.isFetching
            ? (russian ? 'Проверяем…' : 'Checking…')
            : (russian ? 'Проверить работоспособность' : 'Run health check')}
        </button>
        {network.isError && <p role="alert" className="mt-3 text-sm text-red-400">
          {russian ? 'Не удалось запустить диагностику на сервере.' : 'The diagnostic request failed.'}
        </p>}
        {network.data && (
          <div className="mt-3 space-y-2" aria-live="polite">
            <span className={`text-xs font-semibold ${
              network.data.status === 'ok' ? 'text-emerald-400' : 'text-warning-400'
            }`}>
              {network.data.status === 'ok' ? 'OK' : (russian ? 'Требует внимания' : 'Needs attention')}
            </span>
            {network.data.checks.map((check) => (
              <div key={check.name} className="flex items-start gap-2 text-xs">
                <span className={check.ok ? 'text-emerald-400' : 'text-red-400'}>{check.ok ? '✓' : '✕'}</span>
                <span className="font-mono text-dark-300">{check.name}:</span>
                <span className="break-all text-dark-400">{check.detail}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-dark-700/50 bg-dark-800/40 p-4 sm:p-5">
        <h3 className="text-sm font-semibold text-dark-100">
          {russian ? 'Конфигурация и зависимости' : 'Configuration & dependencies'}
        </h3>
        <p className="mt-1 text-xs text-dark-400">
          {russian ? 'Сравнение .env с PostgreSQL без раскрытия значений и ключей доступа.' :
            'Compare environment and PostgreSQL without exposing setting values or secrets.'}
        </p>
        {configReport.isError && <p role="alert" className="mt-2 text-sm text-red-400">
          {russian ? 'Не удалось загрузить диагностику.' : 'Could not load diagnostic information.'}
        </p>}
        {configReport.data && (
          <div className="mt-3 space-y-2">
            <p className="text-xs text-dark-300">
              {russian ? 'Различающихся значений' : 'Environment differences'}:
              <strong className="ml-1">{configReport.data.drift.length}</strong>
              {' · '}{russian ? 'Неизвестных записей' : 'Unknown DB keys'}:
              <strong className="ml-1">{configReport.data.unsupported_rows.length}</strong>
              {' · '}{russian ? 'Проблем зависимостей' : 'Missing dependencies'}:
              <strong className="ml-1">{configReport.data.dependencies.length}</strong>
            </p>
            {configReport.data.dependencies.map((issue) => (
              <p key={issue.enabled_field} className="text-xs text-warning-400">
                {issue.enabled_field}: {issue.missing.join(', ')}
              </p>
            ))}
            {configReport.data.drift.length > 0 && (
              <details className="text-xs text-dark-400">
                <summary className="cursor-pointer">
                  {russian ? 'Показать отличающиеся параметры (без значений)' : 'Show differing keys (no values)'}
                </summary>
                <p className="mt-2 break-all">{configReport.data.drift.map((item) => item.key).join(', ')}</p>
              </details>
            )}
            {configReport.data.unsupported_rows.length > 0 && (
              <details className="text-xs text-dark-400">
                <summary className="cursor-pointer">
                  {russian ? 'Показать устаревшие/неизвестные ключи' : 'Show unsupported DB keys'}
                </summary>
                <p className="mt-2 break-all">{configReport.data.unsupported_rows.join(', ')}</p>
              </details>
            )}
          </div>
        )}
      </section>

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
      {additionalSettings.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-dark-700/50">
          <div className="border-b border-dark-700/40 bg-dark-800/50 px-4 py-3">
            <h3 className="text-sm font-semibold text-dark-100">
              {russian ? 'Другие параметры Mini App' : 'Other Mini App settings'}
            </h3>
            <p className="mt-1 text-xs text-dark-400">
              {russian
                ? 'Новые параметры этого раздела появляются здесь автоматически и больше не дублируются в других категориях.'
                : 'New Mini App controls appear here automatically, without duplicate legacy entries.'}
            </p>
          </div>
          {additionalSettings.map((setting, index) => (
            <SettingsTableRow
              key={setting.key}
              setting={setting}
              isFavorite={isFavorite(setting.key)}
              onToggleFavorite={() => toggleFavorite(setting.key)}
              onUpdate={(value) => save.mutate({ key: setting.key, value })}
              onReset={() => reset.mutate(setting.key)}
              isUpdating={save.isPending}
              isResetting={reset.isPending}
              isLast={index === additionalSettings.length - 1}
            />
          ))}
        </section>
      )}
      <p className="text-xs leading-relaxed text-dark-500">
        {russian
          ? 'Все параметры Mini App теперь редактируются здесь. Данные в PostgreSQL сохранены: изменено только расположение полей.'
          : 'All Mini App options are now edited here; PostgreSQL data is unchanged.'}
      </p>
    </div>
  );
}
