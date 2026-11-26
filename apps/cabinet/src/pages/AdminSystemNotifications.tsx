import { getLocalizedApiErrorMessage } from '@/utils/api-error-display';
import DOMPurify from 'dompurify';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  adminSystemNotificationsApi,
  type NotificationButton,
  type NotificationLanguage,
  type NotificationOverride,
  type SystemNotificationItem,
  type SystemNotificationPreview,
  type SystemNotificationSetting,
} from '../api/adminSystemNotifications';
import { adminSettingsApi } from '../api/adminSettings';
import { AdminBackButton } from '../components/admin';
import { Toggle } from '../components/admin/Toggle';
import {
  TelegramMessageEditor,
  type TelegramMessageEditorHandle,
} from '../components/admin/TelegramMessageEditor';
import { useNativeDialog } from '../platform/hooks/useNativeDialog';
import { useNotify } from '@/platform';
import {
  BackIcon,
  BellIcon,
  CheckIcon,
  EditIcon,
  EyeIcon,
  PlusIcon,
  SearchIcon,
  SendIcon,
  TrashIcon,
  UploadIcon,
} from '@/components/icons';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';

const LANGUAGES: NotificationLanguage[] = ['ru', 'en', 'zh', 'ua', 'fa'];
const LANG_NAMES: Record<NotificationLanguage, string> = {
  ru: 'Русский',
  en: 'English',
  zh: '中文',
  ua: 'Українська',
  fa: 'فارسی',
};
const HTML_TAGS = [
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'span',
  'a',
  'code',
  'pre',
  'blockquote',
  'tg-emoji',
  'br',
];
const HTML_ATTRS = ['href', 'class', 'emoji-id'];

type Filter = 'all' | 'users' | 'admins' | 'active' | 'disabled' | 'modified';
type EditorTab = 'content' | 'buttons' | 'variables' | 'parameters' | 'preview';

function localized(
  value: Record<string, string> | undefined,
  language: string,
  fallback: string,
): string {
  return value?.[language] || value?.en || value?.ru || fallback;
}

function NotificationCard({
  item,
  language,
  onOpen,
  onToggle,
}: {
  item: SystemNotificationItem;
  language: string;
  onOpen: () => void;
  onToggle: (enabled: boolean) => void;
}) {
  const { t } = useTranslation();
  return (
    <article className="rounded-xl border border-dark-700 bg-dark-800 p-3 transition-colors hover:border-accent-500/40 sm:p-4">
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-accent-500/10 text-accent-400">
            <BellIcon className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-dark-100">
                {localized(item.label, language, item.notification_type)}
              </h3>
              {item.is_modified && (
                <span className="rounded-full bg-accent-500/15 px-2 py-0.5 text-2xs font-medium text-accent-300">
                  {t('admin.systemNotifications.modified', 'Изменено')}
                </span>
              )}
              {item.workflow === 'manual' && (
                <span className="rounded-full bg-dark-700 px-2 py-0.5 text-2xs text-dark-300">
                  {t('admin.systemNotifications.manual', 'Ручное')}
                </span>
              )}
            </div>
            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-dark-400">
              {localized(item.description, language, '')}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="rounded-md bg-dark-700 px-2 py-1 text-2xs text-dark-300">
                {localized(item.category_label, language, item.category)}
              </span>
              <span className="rounded-md bg-dark-700 px-2 py-1 text-2xs text-dark-300">
                {item.channels.join(' · ')}
              </span>
            </div>
          </div>
        </div>
        <div className="flex flex-shrink-0 flex-col items-end gap-2">
          <Toggle
            checked={item.enabled}
            aria-label={t('admin.systemNotifications.toggle', 'Включить уведомление')}
            onChange={() => onToggle(!item.enabled)}
          />
          <button
            type="button"
            onClick={onOpen}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-accent-300 transition-colors hover:bg-dark-700"
          >
            <EditIcon />
            {t('admin.systemNotifications.edit', 'Редактировать')}
          </button>
        </div>
      </div>
    </article>
  );
}

function SystemNotificationEditor({ notificationType }: { notificationType: string }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const notify = useNotify();
  const { confirm: confirmDialog } = useNativeDialog();
  const textRef = useRef<HTMLTextAreaElement>(null);
  const visualEditorRef = useRef<TelegramMessageEditorHandle>(null);
  const [activeLanguage, setActiveLanguage] = useState<NotificationLanguage>('ru');
  const [activeTab, setActiveTab] = useState<EditorTab>('content');
  const [textEnabled, setTextEnabled] = useState(false);
  const [textDraft, setTextDraft] = useState('');
  const [buttonsEnabled, setButtonsEnabled] = useState(false);
  const [buttonRows, setButtonRows] = useState<NotificationButton[][]>([]);
  const [mediaMode, setMediaMode] = useState<'inherit' | 'none' | 'photo' | 'video'>('inherit');
  const [mediaFileId, setMediaFileId] = useState('');
  const [settingDrafts, setSettingDrafts] = useState<Record<string, string>>({});
  const [savingSettingKey, setSavingSettingKey] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [preview, setPreview] = useState<SystemNotificationPreview | null>(null);
  const [emojiId, setEmojiId] = useState('');
  const [emojiFallback, setEmojiFallback] = useState('⭐');
  const [emojiDialogOpen, setEmojiDialogOpen] = useState(false);
  const [variableSearch, setVariableSearch] = useState('');
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const detailQuery = useQuery({
    queryKey: ['admin', 'system-notification', notificationType],
    queryFn: () => adminSystemNotificationsApi.get(notificationType),
    enabled: Boolean(notificationType),
  });
  const detail = detailQuery.data;
  const currentOverride = detail?.overrides?.[activeLanguage] ?? {};

  useEffect(() => {
    if (!detail) return;
    const current = detail.overrides?.[activeLanguage] ?? {};
    setTextEnabled(typeof current.text === 'string');
    setTextDraft(current.text ?? '');
    setButtonsEnabled(Array.isArray(current.buttons));
    setButtonRows(current.buttons ?? []);
    setMediaMode(current.media_type ?? 'inherit');
    setMediaFileId(current.media_file_id ?? '');
    setSettingDrafts(
      Object.fromEntries(
        (detail.settings ?? []).map((setting) => [setting.key, String(setting.current ?? '')]),
      ),
    );
    setIsDirty(false);
    setPreview(null);
  }, [detail, activeLanguage]);

  const notifyError = useCallback(
    (error: unknown) => notify.error(getLocalizedApiErrorMessage(error, t('common.error'), t)),
    [notify, t],
  );
  const invalidateDetail = () => {
    queryClient.invalidateQueries({ queryKey: ['admin', 'system-notification', notificationType] });
    queryClient.invalidateQueries({ queryKey: ['admin', 'system-notifications'] });
  };
  const draft = useMemo<NotificationOverride>(() => {
    const value: NotificationOverride = {};
    if (textEnabled) value.text = textDraft;
    else value.text = null;
    if (buttonsEnabled) value.buttons = buttonRows;
    else value.buttons = null;
    value.media_type = mediaMode === 'inherit' ? null : mediaMode;
    value.media_file_id = mediaMode === 'photo' || mediaMode === 'video' ? mediaFileId : null;
    return value;
  }, [textEnabled, textDraft, buttonsEnabled, buttonRows, mediaMode, mediaFileId]);

  const saveMutation = useMutation({
    mutationFn: () => adminSystemNotificationsApi.update(notificationType, activeLanguage, draft),
    onSuccess: () => {
      invalidateDetail();
      setIsDirty(false);
      notify.success(t('admin.systemNotifications.saved', 'Настройки уведомления сохранены'));
    },
    onError: notifyError,
  });
  const resetMutation = useMutation({
    mutationFn: () => adminSystemNotificationsApi.reset(notificationType, activeLanguage),
    onSuccess: () => {
      invalidateDetail();
      setIsDirty(false);
      notify.success(t('admin.systemNotifications.reset', 'Используются настройки обработчика'));
    },
    onError: notifyError,
  });
  const previewMutation = useMutation({
    mutationFn: () => adminSystemNotificationsApi.preview(notificationType, activeLanguage, draft),
    onSuccess: setPreview,
    onError: notifyError,
  });
  const testMutation = useMutation({
    mutationFn: () => adminSystemNotificationsApi.sendTest(notificationType, activeLanguage, draft),
    onSuccess: () =>
      notify.success(t('admin.systemNotifications.testSent', 'Тест отправлен вам в Telegram')),
    onError: notifyError,
  });
  const uploadMutation = useMutation({
    mutationFn: (file: File) =>
      adminSystemNotificationsApi.uploadMedia(file, mediaMode === 'video' ? 'video' : 'photo'),
    onMutate: () => setUploading(true),
    onSuccess: (data) => {
      setMediaMode(data.media_type);
      setMediaFileId(data.file_id);
      setIsDirty(true);
      notify.success(t('admin.systemNotifications.mediaUploaded', 'Медиа загружено в Telegram'));
    },
    onError: notifyError,
    onSettled: () => setUploading(false),
  });

  const updateSystemSetting = async (setting: SystemNotificationSetting, value: unknown) => {
    setSavingSettingKey(setting.key);
    try {
      await adminSettingsApi.updateSetting(setting.key, value);
      await queryClient.invalidateQueries({ queryKey: ['admin', 'system-notifications'] });
      await queryClient.invalidateQueries({
        queryKey: ['admin', 'system-notification', notificationType],
      });
      notify.success(t('admin.systemNotifications.settingSaved', 'Параметр сохранён'));
    } catch (error) {
      notifyError(error);
    } finally {
      setSavingSettingKey(null);
    }
  };

  const insertAtCursor = (token: string) => {
    const textarea = textRef.current;
    if (!textarea) {
      if (visualEditorRef.current) {
        visualEditorRef.current.insertHtml(token);
      } else {
        const startingTemplate =
          detail?.default_templates_by_language?.[activeLanguage]?.[0]?.text ?? '';
        setTextDraft((value) => `${value || startingTemplate}${token}`);
      }
      setTextEnabled(true);
      setIsDirty(true);
      return;
    }
    const start = textarea.selectionStart ?? textDraft.length;
    const end = textarea.selectionEnd ?? textDraft.length;
    const next = textDraft.slice(0, start) + token + textDraft.slice(end);
    setTextDraft(next);
    setTextEnabled(true);
    setIsDirty(true);
    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const addButton = (rowIndex: number) => {
    const button: NotificationButton = { text: '', action_type: 'url', action_value: '' };
    setButtonRows((rows) => {
      const next = rows.map((row) => [...row]);
      if (!next[rowIndex]) next[rowIndex] = [];
      next[rowIndex].push(button);
      return next;
    });
    setButtonsEnabled(true);
    setIsDirty(true);
  };

  const updateButton = (
    rowIndex: number,
    buttonIndex: number,
    patch: Partial<NotificationButton>,
  ) => {
    setButtonRows((rows) =>
      rows.map((row, index) =>
        index === rowIndex
          ? row.map((button, innerIndex) =>
              innerIndex === buttonIndex ? { ...button, ...patch } : button,
            )
          : row,
      ),
    );
    setIsDirty(true);
  };

  const removeButton = (rowIndex: number, buttonIndex: number) => {
    setButtonRows((rows) =>
      rows.map((row, index) =>
        index === rowIndex ? row.filter((_, innerIndex) => innerIndex !== buttonIndex) : row,
      ),
    );
    setIsDirty(true);
  };

  const addRow = () => {
    setButtonRows((rows) => [...rows, []]);
    setButtonsEnabled(true);
    setIsDirty(true);
  };

  if (detailQuery.isLoading || !detail) {
    return (
      <SkeletonGroup className="space-y-3">
        <Skeleton variant="card" count={3} className="h-24 rounded-xl" />
      </SkeletonGroup>
    );
  }

  const label = localized(detail.label, i18n.language, detail.notification_type);
  const customFields = currentOverride;
  const defaultTemplates = detail.default_templates_by_language?.[activeLanguage] ?? [];
  const defaultButtons = detail.default_buttons_by_language?.[activeLanguage] ?? [];
  const tabs: Array<{ id: EditorTab; label: string }> = [
    { id: 'content', label: t('admin.systemNotifications.content', 'Содержимое') },
    { id: 'buttons', label: t('admin.systemNotifications.buttons', 'Кнопки') },
    { id: 'variables', label: t('admin.systemNotifications.variables', 'Переменные') },
    ...(detail.settings?.length
      ? [
          {
            id: 'parameters' as const,
            label: t('admin.systemNotifications.parameters', 'Параметры'),
          },
        ]
      : []),
    { id: 'preview', label: t('admin.systemNotifications.preview', 'Предпросмотр') },
  ];
  const allVariables = [
    ...new Set([...(detail.common_context_vars ?? []), ...detail.context_vars]),
  ];
  const filteredVariables = allVariables.filter((variable) =>
    variable.toLowerCase().includes(variableSearch.toLowerCase()),
  );

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={() => navigate('/admin/system-notifications')}
          aria-label={t('common.back', 'Назад')}
          className="mt-0.5 rounded-lg p-2 text-dark-300 transition-colors hover:bg-dark-700 hover:text-dark-100"
        >
          <BackIcon />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-dark-100 sm:text-lg">{label}</h2>
            {detail.is_modified && (
              <span className="rounded-full bg-accent-500/15 px-2 py-0.5 text-2xs text-accent-300">
                {t('admin.systemNotifications.modified', 'Изменено')}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-dark-400">
            {localized(detail.description, i18n.language, '')}
          </p>
          <p className="mt-1 text-2xs text-dark-500">{detail.default_message_note}</p>
        </div>
      </div>

      <section className="flex items-center justify-between gap-3 rounded-xl border border-dark-700 bg-dark-800 p-3">
        <div>
          <p className="text-sm font-medium text-dark-100">
            {t('admin.systemNotifications.enabled', 'Отправка уведомления')}
          </p>
          <p className="mt-0.5 text-xs text-dark-400">
            {detail.enabled_source === 'system_settings'
              ? t(
                  'admin.systemNotifications.existingSettingToggle',
                  'Используются связанные настройки бота',
                )
              : detail.enabled_override === null
                ? t('admin.systemNotifications.inherited', 'Стандартное поведение обработчика')
                : t(
                    'admin.systemNotifications.globalToggleHint',
                    'Настройка применяется к Telegram-доставке этого типа',
                  )}
          </p>
        </div>
        <Toggle
          checked={detail.enabled}
          aria-label={t('admin.systemNotifications.enabled', 'Отправка уведомления')}
          onChange={async () => {
            try {
              if (detail.enabled_source === 'system_settings') {
                await adminSystemNotificationsApi.setExistingEnabled(
                  notificationType,
                  !detail.enabled,
                );
                invalidateDetail();
              } else {
                await adminSystemNotificationsApi.setEnabled(notificationType, !detail.enabled);
                invalidateDetail();
              }
            } catch (error) {
              notifyError(error);
            }
          }}
        />
      </section>

      <div
        className="flex gap-1 overflow-x-auto rounded-lg bg-dark-900 p-1"
        role="tablist"
        aria-label={t('admin.systemNotifications.editorSections', 'Разделы редактора')}
      >
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`whitespace-nowrap rounded-md px-3 py-2 text-xs font-medium transition-colors ${activeTab === tab.id ? 'bg-dark-700 text-dark-100' : 'text-dark-400 hover:text-dark-200'}`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-dark-700 bg-dark-800 p-3 sm:p-4">
        {activeTab === 'content' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-dark-100">
                  {t('admin.systemNotifications.messageOverride', 'Текст сообщения')}
                </h3>
                <p className="mt-1 text-xs text-dark-400">
                  {t(
                    'admin.systemNotifications.inheritText',
                    'Без override продолжает использоваться текст из существующего обработчика.',
                  )}
                </p>
              </div>
              <Toggle
                checked={textEnabled}
                aria-label={t(
                  'admin.systemNotifications.overrideTextToggle',
                  'Переопределить текст',
                )}
                onChange={() => {
                  if (!textEnabled && !textDraft.trim() && defaultTemplates[0]) {
                    setTextDraft(defaultTemplates[0].text);
                  }
                  setTextEnabled((value) => !value);
                  setIsDirty(true);
                }}
              />
            </div>
            {!textEnabled && defaultTemplates.length > 0 && (
              <div className="flex flex-col gap-2 rounded-lg border border-dark-700 bg-dark-900/60 p-3">
                <p className="text-xs font-medium text-dark-200">
                  {t('admin.systemNotifications.builtInMessages', 'Штатные варианты сообщения')}
                </p>
                {defaultTemplates.map((template) => (
                  <article
                    key={template.key}
                    className="flex flex-col gap-2 rounded-md border border-dark-700 bg-dark-800 p-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-medium text-dark-300">
                        {localized(template.label, i18n.language, template.key)}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setTextDraft(template.text);
                          setTextEnabled(true);
                          setIsDirty(true);
                        }}
                        className="rounded-md border border-dark-600 px-2.5 py-1.5 text-xs text-accent-300 hover:border-accent-500/50"
                      >
                        {t(
                          'admin.systemNotifications.useBuiltInMessage',
                          'Использовать этот текст',
                        )}
                      </button>
                    </div>
                    <iframe
                      title={`${label}: ${localized(template.label, i18n.language, template.key)}`}
                      sandbox=""
                      className="h-36 w-full rounded-md border-0"
                      srcDoc={`<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;padding:12px;background:#111827;color:#f3f4f6;font:14px/1.5 system-ui;white-space:pre-wrap;overflow-wrap:anywhere;">${DOMPurify.sanitize(template.text, { ALLOWED_TAGS: HTML_TAGS, ALLOWED_ATTR: HTML_ATTRS })}</body></html>`}
                    />
                    <p className="text-2xs text-dark-500">
                      {template.variables.length
                        ? `${t('admin.systemNotifications.variables', 'Переменные')}: ${template.variables.map((variable) => `{${variable}}`).join(', ')}`
                        : t(
                            'admin.systemNotifications.noVariables',
                            'Для этого типа нет доступных переменных.',
                          )}
                    </p>
                  </article>
                ))}
              </div>
            )}
            {textEnabled && (
              <>
                <button
                  type="button"
                  onClick={() => setEmojiDialogOpen(true)}
                  className="rounded-md border border-dark-600 bg-dark-900 px-2.5 py-1.5 text-xs text-dark-200 hover:border-accent-500/50"
                >
                  Telegram Emoji
                </button>
                <TelegramMessageEditor
                  ref={visualEditorRef}
                  value={textDraft}
                  variables={allVariables}
                  onChange={(value) => {
                    setTextDraft(value);
                    setIsDirty(true);
                  }}
                  textareaRef={textRef}
                />
                <p className="text-2xs text-dark-500">
                  {t(
                    'admin.systemNotifications.htmlHint',
                    'Разрешён только HTML, поддерживаемый Telegram Bot API. Значения переменных экранируются при отправке.',
                  )}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <label htmlFor="notification-language" className="text-xs text-dark-400">
                    {t('admin.systemNotifications.language', 'Язык override')}
                  </label>
                  <select
                    id="notification-language"
                    value={activeLanguage}
                    onChange={(event) =>
                      setActiveLanguage(event.target.value as NotificationLanguage)
                    }
                    className="input w-auto min-w-28 py-1.5 text-xs"
                  >
                    {LANGUAGES.map((lang) => (
                      <option key={lang} value={lang}>
                        {LANG_NAMES[lang]}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}
          </div>
        )}
        {activeTab === 'buttons' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-dark-100">
                  {t('admin.systemNotifications.buttonOverride', 'Клавиатура')}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-dark-400">
                  {t(
                    'admin.systemNotifications.inheritButtons',
                    'Пока override не задан, используются существующие кнопки обработчика. Callback можно переиспользовать только из штатной клавиатуры этого события.',
                  )}
                </p>
              </div>
              <Toggle
                checked={buttonsEnabled}
                aria-label={t(
                  'admin.systemNotifications.overrideButtonsToggle',
                  'Переопределить кнопки',
                )}
                onChange={() => {
                  if (!buttonsEnabled && buttonRows.length === 0 && defaultButtons.length > 0) {
                    setButtonRows(
                      defaultButtons.map((row) => row.map((button) => ({ ...button }))),
                    );
                  }
                  setButtonsEnabled((value) => !value);
                  setIsDirty(true);
                }}
              />
            </div>
            {!buttonsEnabled && defaultButtons.length > 0 && (
              <div className="flex flex-col gap-2 rounded-lg border border-dark-700 bg-dark-900/60 p-3">
                <p className="text-xs font-medium text-dark-200">
                  {t('admin.systemNotifications.builtInKeyboard', 'Штатная клавиатура')}
                </p>
                {defaultButtons.map((row, rowIndex) => (
                  <div key={`built-in-row-${rowIndex}`} className="flex flex-wrap gap-1.5">
                    {row.map((button, buttonIndex) => (
                      <span
                        key={`built-in-button-${rowIndex}-${buttonIndex}`}
                        className="rounded-md border border-dark-700 bg-dark-800 px-2 py-1.5 text-xs text-accent-300"
                        title={`${button.action_type}: ${button.action_value}`}
                      >
                        {button.text}
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            )}
            {buttonsEnabled && (
              <div className="space-y-3">
                {defaultButtons.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setButtonRows(
                        defaultButtons.map((row) => row.map((button) => ({ ...button }))),
                      );
                      setIsDirty(true);
                    }}
                    className="rounded-md border border-dark-600 px-2.5 py-1.5 text-xs text-accent-300 hover:border-accent-500/50"
                  >
                    {t(
                      'admin.systemNotifications.loadBuiltInKeyboard',
                      'Загрузить штатную клавиатуру',
                    )}
                  </button>
                )}
                {buttonRows.map((row, rowIndex) => (
                  <div
                    key={`row-${rowIndex}`}
                    className="rounded-lg border border-dark-700 bg-dark-900/60 p-2.5"
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <p className="text-xs font-medium text-dark-300">
                        {t('admin.systemNotifications.buttonRow', 'Строка {{number}}', {
                          number: rowIndex + 1,
                        })}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setButtonRows((rows) => rows.filter((_, index) => index !== rowIndex));
                          setIsDirty(true);
                        }}
                        className="rounded p-1 text-dark-400 hover:bg-dark-700 hover:text-error-400"
                        aria-label={t('admin.systemNotifications.removeRow', 'Удалить строку')}
                      >
                        <TrashIcon />
                      </button>
                    </div>
                    <div className="flex flex-col gap-2">
                      {row.map((button, buttonIndex) => (
                        <div
                          key={`button-${rowIndex}-${buttonIndex}`}
                          className="grid grid-cols-1 gap-2 rounded-md border border-dark-700 p-2 sm:grid-cols-[1fr_10rem_1fr_auto]"
                        >
                          <input
                            aria-label={t('admin.systemNotifications.buttonText', 'Текст кнопки')}
                            value={button.text}
                            onChange={(event) =>
                              updateButton(rowIndex, buttonIndex, { text: event.target.value })
                            }
                            className="input"
                            placeholder={t('admin.systemNotifications.buttonText', 'Текст кнопки')}
                          />
                          <select
                            aria-label={t(
                              'admin.systemNotifications.buttonAction',
                              'Действие кнопки',
                            )}
                            value={button.action_type}
                            onChange={(event) =>
                              updateButton(rowIndex, buttonIndex, {
                                action_type: event.target
                                  .value as NotificationButton['action_type'],
                                action_value: '',
                              })
                            }
                            className="input"
                          >
                            <option value="url">URL</option>
                            <option value="deep_link">Telegram Deep Link</option>
                            <option value="mini_app">Mini App</option>
                            <option value="callback">Callback существующего</option>
                          </select>
                          <input
                            aria-label={t(
                              'admin.systemNotifications.buttonValue',
                              'Значение действия',
                            )}
                            value={button.action_value}
                            onChange={(event) =>
                              updateButton(rowIndex, buttonIndex, {
                                action_value: event.target.value,
                              })
                            }
                            className="input"
                            placeholder={
                              button.action_type === 'deep_link'
                                ? 'start-параметр'
                                : button.action_type === 'callback'
                                  ? 'callback_data из штатной кнопки'
                                  : 'https://…'
                            }
                          />
                          <button
                            type="button"
                            onClick={() => removeButton(rowIndex, buttonIndex)}
                            className="rounded-md px-2 text-dark-400 hover:bg-dark-700 hover:text-error-400"
                            aria-label={t(
                              'admin.systemNotifications.removeButton',
                              'Удалить кнопку',
                            )}
                          >
                            <TrashIcon />
                          </button>
                          <input
                            aria-label={t(
                              'admin.systemNotifications.emojiId',
                              'Telegram custom emoji ID',
                            )}
                            value={button.icon_custom_emoji_id ?? ''}
                            onChange={(event) =>
                              updateButton(rowIndex, buttonIndex, {
                                icon_custom_emoji_id: event.target.value || null,
                              })
                            }
                            className="input sm:col-span-4"
                            placeholder={t(
                              'admin.systemNotifications.emojiId',
                              'Telegram custom emoji ID (необязательно)',
                            )}
                            inputMode="numeric"
                          />
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => addButton(rowIndex)}
                      className="mt-2 inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-accent-300 hover:bg-dark-700"
                    >
                      <PlusIcon />
                      {t('admin.systemNotifications.addButton', 'Добавить кнопку')}
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={addRow}
                  className="inline-flex items-center gap-1 rounded-md border border-dark-600 px-3 py-2 text-xs text-dark-200 hover:border-accent-500/50"
                >
                  <PlusIcon />
                  {t('admin.systemNotifications.addButtonRow', 'Добавить строку')}
                </button>
                <p className="text-2xs text-dark-500">
                  {t(
                    'admin.systemNotifications.emptyButtonsHint',
                    'Пустой список означает отправку без кнопок.',
                  )}
                </p>
              </div>
            )}
          </div>
        )}

        {activeTab === 'variables' && (
          <div className="space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-dark-100">
                {t('admin.systemNotifications.variables', 'Переменные')}
              </h3>
              <p className="mt-1 text-xs text-dark-400">
                {t(
                  'admin.systemNotifications.variablesHint',
                  'Список сформирован из контекста существующего события. Нажмите переменную, чтобы вставить её в текст.',
                )}
              </p>
            </div>
            <div className="relative">
              <SearchIcon className="absolute left-3 top-2.5 h-4 w-4 text-dark-500" />
              <input
                value={variableSearch}
                onChange={(event) => setVariableSearch(event.target.value)}
                className="input pl-9"
                placeholder={t('admin.systemNotifications.searchVariables', 'Поиск переменных')}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {filteredVariables.map((variable) => (
                <button
                  key={variable}
                  type="button"
                  onClick={() => {
                    setActiveTab('content');
                    setTextEnabled(true);
                    insertAtCursor(`{${variable}}`);
                  }}
                  className="rounded-md border border-dark-700 bg-dark-900 px-2.5 py-1.5 font-mono text-xs text-accent-300 hover:border-accent-500/50"
                >{`{${variable}}`}</button>
              ))}
              {filteredVariables.length === 0 && (
                <p className="text-xs text-dark-500">
                  {t(
                    'admin.systemNotifications.noVariables',
                    'Для этого типа нет доступных переменных.',
                  )}
                </p>
              )}
            </div>
          </div>
        )}

        {activeTab === 'parameters' && detail.settings.length > 0 && (
          <div className="flex flex-col gap-3">
            <div>
              <h3 className="text-sm font-semibold text-dark-100">
                {t('admin.systemNotifications.parameters', 'Параметры обработчика')}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-dark-400">
                {t(
                  'admin.systemNotifications.parametersHint',
                  'Изменения сохраняются в существующие настройки бота; отдельные дублирующие значения не создаются.',
                )}
              </p>
            </div>
            {detail.settings.map((setting) => {
              const draftValue = settingDrafts[setting.key] ?? String(setting.current ?? '');
              const disabled = setting.read_only || setting.env_locked || setting.is_master;
              const invalidNumber =
                setting.type === 'number' &&
                (!draftValue.trim() || !Number.isFinite(Number(draftValue)));
              return (
                <div
                  key={setting.key}
                  className="flex flex-col gap-3 rounded-lg border border-dark-700 bg-dark-900/60 p-3 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-dark-100">{setting.name}</p>
                    <code className="mt-1 block break-all font-mono text-2xs text-dark-500">
                      {setting.key}
                    </code>
                    {setting.description && (
                      <p className="mt-1 text-xs leading-relaxed text-dark-400">
                        {setting.description}
                      </p>
                    )}
                    {setting.warning && (
                      <p className="mt-1 text-2xs leading-relaxed text-warning-300">
                        {setting.warning}
                      </p>
                    )}
                    {setting.is_master && (
                      <p className="mt-1 text-2xs text-dark-500">
                        {t(
                          'admin.systemNotifications.masterSettingHint',
                          'Общий переключатель влияет и на другие уведомления; изменяйте его в общих настройках.',
                        )}
                      </p>
                    )}
                    {setting.format && (
                      <p className="mt-1 text-2xs text-dark-500">{setting.format}</p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {setting.type === 'boolean' ? (
                      <Toggle
                        checked={Boolean(setting.current)}
                        disabled={disabled || savingSettingKey === setting.key}
                        aria-label={setting.name}
                        onChange={() => void updateSystemSetting(setting, !setting.current)}
                      />
                    ) : (
                      <>
                        <input
                          type={setting.type === 'number' ? 'number' : 'text'}
                          value={draftValue}
                          disabled={disabled || savingSettingKey === setting.key}
                          onChange={(event) =>
                            setSettingDrafts((drafts) => ({
                              ...drafts,
                              [setting.key]: event.target.value,
                            }))
                          }
                          className="input w-28"
                          aria-label={setting.name}
                        />
                        <button
                          type="button"
                          disabled={disabled || invalidNumber || savingSettingKey === setting.key}
                          onClick={() =>
                            void updateSystemSetting(
                              setting,
                              setting.type === 'number' ? Number(draftValue) : draftValue,
                            )
                          }
                          className="rounded-md border border-dark-600 px-3 py-2 text-xs text-dark-200 hover:bg-dark-700 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          {savingSettingKey === setting.key
                            ? t('common.loading')
                            : t('common.save', 'Сохранить')}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {activeTab === 'preview' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-dark-100">
                  {t('admin.systemNotifications.preview', 'Предпросмотр')}
                </h3>
                <p className="mt-1 text-xs text-dark-400">
                  {t(
                    'admin.systemNotifications.previewHint',
                    'Используются безопасные примерные значения. Тестовая доставка идёт только вам.',
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => previewMutation.mutate()}
                disabled={previewMutation.isPending}
                className="inline-flex items-center gap-1.5 rounded-lg border border-dark-600 px-3 py-2 text-xs text-dark-200 hover:bg-dark-700 disabled:opacity-50"
              >
                <EyeIcon />
                {t('admin.systemNotifications.renderPreview', 'Обновить просмотр')}
              </button>
            </div>
            <div className="mx-auto max-w-md rounded-2xl border border-dark-600 bg-dark-900 p-4 shadow-lg">
              <div className="mb-2 text-2xs text-dark-300">
                {t('admin.systemNotifications.telegramPreview', 'Telegram · сообщение')}
              </div>
              {previewMutation.isPending ? (
                <Skeleton variant="card" className="h-16" />
              ) : preview ? (
                <div className="flex flex-col gap-3">
                  {preview.media_type && preview.media_type !== 'none' && (
                    <div className="rounded-lg border border-dark-700 bg-dark-800 px-3 py-2 text-xs text-dark-300">
                      {preview.media_type === 'photo'
                        ? t(
                            'admin.systemNotifications.previewPhoto',
                            'Фото будет отправлено вместе с сообщением',
                          )
                        : t(
                            'admin.systemNotifications.previewVideo',
                            'Видео будет отправлено вместе с сообщением',
                          )}
                    </div>
                  )}
                  {preview.text ? (
                    <iframe
                      title={t('admin.systemNotifications.telegramPreview', 'Telegram preview')}
                      sandbox=""
                      className="h-56 w-full rounded-lg border-0"
                      srcDoc={`<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;padding:16px;background:#111827;color:#f3f4f6;font:14px/1.5 system-ui;white-space:pre-wrap;overflow-wrap:anywhere;">${DOMPurify.sanitize(preview.text, { ALLOWED_TAGS: HTML_TAGS, ALLOWED_ATTR: HTML_ATTRS })}</body></html>`}
                    />
                  ) : (
                    <p className="text-xs leading-relaxed text-dark-300">
                      {preview.default_message_note}
                    </p>
                  )}
                  {preview.buttons?.length ? (
                    <div
                      className="flex flex-col gap-1.5"
                      aria-label={t('admin.systemNotifications.buttons', 'Кнопки')}
                    >
                      {preview.buttons.map((row, rowIndex) => (
                        <div key={`preview-row-${rowIndex}`} className="flex flex-wrap gap-1.5">
                          {row.map((button, buttonIndex) => (
                            <button
                              key={`preview-button-${rowIndex}-${buttonIndex}`}
                              type="button"
                              disabled
                              className="flex-1 rounded-md border border-dark-700 bg-dark-800 px-2 py-1.5 text-xs text-accent-300 disabled:opacity-100"
                            >
                              {button.text}
                            </button>
                          ))}
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : (
                <p className="text-xs leading-relaxed text-dark-300">
                  {detail.default_message_note}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => testMutation.mutate()}
              disabled={
                testMutation.isPending ||
                (!textEnabled && !detail.default_text_available) ||
                (textEnabled && !textDraft.trim())
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent-500 px-3 py-2 text-xs font-medium text-on-accent hover:bg-accent-600 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <SendIcon />
              {testMutation.isPending
                ? t('common.loading')
                : t('admin.systemNotifications.sendTest', 'Отправить тест вам')}
            </button>
            {detail.default_text_source === 'existing-handler' && (
              <p className="text-2xs text-dark-500">
                {t(
                  'admin.systemNotifications.defaultPreviewNote',
                  'Предпросмотр встроенного текста появится после явного override: стандартный текст собирается обработчиком события, он не копируется в новую таблицу.',
                )}
              </p>
            )}
          </div>
        )}
      </div>

      <section className="rounded-xl border border-dark-700 bg-dark-800 p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-dark-100">
              {t('admin.systemNotifications.media', 'Медиа')}
            </p>
            <p className="mt-1 text-xs text-dark-400">
              {mediaFileId
                ? t('admin.systemNotifications.fileReady', 'Файл готов к отправке через Telegram')
                : t(
                    'admin.systemNotifications.uploadMediaHint',
                    'Сначала загрузите файл, затем сохраните override.',
                  )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label={t('admin.systemNotifications.mediaMode', 'Тип медиа')}
              value={mediaMode}
              onChange={(event) => {
                setMediaMode(event.target.value as typeof mediaMode);
                setIsDirty(true);
              }}
              className="input w-auto"
            >
              <option value="inherit">
                {t('admin.systemNotifications.inheritMedia', 'Наследовать')}
              </option>
              <option value="none">{t('admin.systemNotifications.noMedia', 'Без медиа')}</option>
              <option value="photo">{t('admin.systemNotifications.photo', 'Фото')}</option>
              <option value="video">{t('admin.systemNotifications.video', 'Видео')}</option>
            </select>
            {(mediaMode === 'photo' || mediaMode === 'video') && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={mediaMode === 'photo' ? 'image/*' : 'video/*'}
                  className="sr-only"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) uploadMutation.mutate(file);
                    event.currentTarget.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-dark-600 px-3 py-2 text-xs text-dark-200 hover:bg-dark-700 disabled:opacity-50"
                >
                  <UploadIcon />
                  {uploading
                    ? t('common.loading')
                    : t('admin.systemNotifications.uploadMedia', 'Загрузить')}
                </button>
              </>
            )}
          </div>
        </div>
        {mediaFileId && (
          <p className="mt-2 break-all font-mono text-2xs text-dark-500">file_id: {mediaFileId}</p>
        )}
      </section>

      {emojiDialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setEmojiDialogOpen(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="premium-emoji-title"
            className="w-full max-w-sm rounded-xl border border-dark-600 bg-dark-800 p-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3">
              <h3 id="premium-emoji-title" className="text-sm font-semibold text-dark-100">
                Telegram Emoji
              </h3>
              <button
                type="button"
                onClick={() => setEmojiDialogOpen(false)}
                className="rounded-md px-2 py-1 text-dark-400 hover:bg-dark-700"
                aria-label={t('common.close', 'Закрыть')}
              >
                ×
              </button>
            </div>
            <label className="mt-3 block text-xs text-dark-300" htmlFor="premium-emoji-id">
              {t('admin.systemNotifications.emojiId', 'ID эмодзи')}
            </label>
            <input
              id="premium-emoji-id"
              value={emojiId}
              onChange={(event) => setEmojiId(event.target.value)}
              className="input mt-1"
              inputMode="numeric"
              placeholder="5368324170671202286"
            />
            <label className="mt-3 block text-xs text-dark-300" htmlFor="premium-emoji-fallback">
              {t('admin.systemNotifications.emojiFallback', 'Резервный символ')}
            </label>
            <input
              id="premium-emoji-fallback"
              value={emojiFallback}
              onChange={(event) => setEmojiFallback(event.target.value)}
              className="input mt-1"
              maxLength={4}
            />
            <button
              type="button"
              disabled={!/^[0-9]{1,32}$/.test(emojiId) || !emojiFallback}
              onClick={() => {
                insertAtCursor(`<tg-emoji emoji-id="${emojiId}">${emojiFallback}</tg-emoji>`);
                setEmojiDialogOpen(false);
              }}
              className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-accent-500 px-3 py-2 text-sm font-medium text-on-accent disabled:opacity-40"
            >
              <CheckIcon />
              {t('admin.systemNotifications.insertEmoji', 'Вставить')}
            </button>
          </section>
        </div>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={async () => {
            if (
              await confirmDialog(
                t(
                  'admin.systemNotifications.resetConfirm',
                  'Сбросить все пользовательские изменения этого языка?',
                ),
              )
            )
              resetMutation.mutate();
          }}
          disabled={
            !customFields || Object.keys(customFields).length === 0 || resetMutation.isPending
          }
          className="inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs text-warning-300 hover:bg-dark-800 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <TrashIcon />
          {t('admin.systemNotifications.resetDefault', 'Восстановить стандартное')}
        </button>
        <button
          type="button"
          onClick={() => saveMutation.mutate()}
          disabled={!isDirty || saveMutation.isPending || (textEnabled && !textDraft.trim())}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-accent-500 px-4 py-2.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-600 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <CheckIcon />
          {saveMutation.isPending ? t('common.loading') : t('common.save')}
        </button>
      </div>
    </div>
  );
}

export default function AdminSystemNotifications() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { type } = useParams<{ type: string }>();
  const queryClient = useQueryClient();
  const notify = useNotify();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const listQuery = useQuery({
    queryKey: ['admin', 'system-notifications'],
    queryFn: adminSystemNotificationsApi.list,
  });

  const toggleMutation = useMutation({
    mutationFn: ({ notificationType, enabled }: { notificationType: string; enabled: boolean }) =>
      adminSystemNotificationsApi.setEnabled(notificationType, enabled),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'system-notifications'] }),
    onError: (error) => notify.error(getLocalizedApiErrorMessage(error, t('common.error'), t)),
  });

  const filteredItems = useMemo(() => {
    const items = listQuery.data?.items ?? [];
    const normalizedSearch = search.trim().toLocaleLowerCase();
    return items.filter((item) => {
      const label = localized(
        item.label,
        i18n.language,
        item.notification_type,
      ).toLocaleLowerCase();
      const description = localized(item.description, i18n.language, '').toLocaleLowerCase();
      const matchesSearch =
        !normalizedSearch ||
        `${label} ${description} ${item.notification_type}`
          .toLocaleLowerCase()
          .includes(normalizedSearch);
      const matchesFilter =
        filter === 'all' ||
        (filter === 'users' && item.recipient === 'users') ||
        (filter === 'admins' && item.recipient === 'admins') ||
        (filter === 'active' && item.enabled) ||
        (filter === 'disabled' && !item.enabled) ||
        (filter === 'modified' && item.is_modified);
      return matchesSearch && matchesFilter;
    });
  }, [filter, i18n.language, listQuery.data?.items, search]);

  const groupedItems = useMemo(() => {
    const groups = new Map<string, SystemNotificationItem[]>();
    for (const item of filteredItems) {
      const key = item.category;
      groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    return [...groups.entries()];
  }, [filteredItems]);

  const filters: Array<{ id: Filter; label: string }> = [
    { id: 'all', label: t('admin.systemNotifications.filterAll', 'Все') },
    { id: 'users', label: t('admin.systemNotifications.filterUsers', 'Пользователям') },
    { id: 'admins', label: t('admin.systemNotifications.filterAdmins', 'Администраторам') },
    { id: 'active', label: t('admin.systemNotifications.filterActive', 'Активные') },
    { id: 'disabled', label: t('admin.systemNotifications.filterDisabled', 'Отключённые') },
    { id: 'modified', label: t('admin.systemNotifications.filterModified', 'Изменённые') },
  ];

  return (
    <main className="mx-auto max-w-6xl space-y-4 px-3 py-4 sm:space-y-5 sm:px-5 sm:py-6">
      {type ? (
        <SystemNotificationEditor notificationType={type} />
      ) : (
        <>
          <header className="flex items-center gap-3">
            <AdminBackButton className="flex-shrink-0 rounded-xl border border-dark-700 bg-dark-800 p-1.5 transition-colors hover:bg-dark-700 sm:p-2" />
            <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-accent-500/15 text-accent-300">
              <BellIcon className="h-6 w-6" />
            </span>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-lg font-bold text-dark-100 sm:text-xl">
                {t('admin.systemNotifications.title', 'Системные уведомления')}
              </h1>
              <p className="mt-0.5 text-xs text-dark-400">
                {t(
                  'admin.systemNotifications.description',
                  'Управление автоматическими сообщениями Telegram-бота',
                )}
              </p>
            </div>
          </header>

          <section className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ['total', t('admin.systemNotifications.total', 'Всего')],
              ['active', t('admin.systemNotifications.active', 'Активные')],
              ['disabled', t('admin.systemNotifications.disabled', 'Отключённые')],
              ['modified', t('admin.systemNotifications.modified', 'Изменённые')],
            ].map(([key, label]) => (
              <div key={key} className="rounded-xl border border-dark-700 bg-dark-800 px-3 py-2.5">
                <p className="text-2xs text-dark-400">{label}</p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-dark-100">
                  {listQuery.data?.summary[key as keyof typeof listQuery.data.summary] ?? '—'}
                </p>
              </div>
            ))}
          </section>

          <section className="space-y-3 rounded-xl border border-dark-700 bg-dark-800 p-3 sm:p-4">
            <div className="relative">
              <SearchIcon className="absolute left-3 top-2.5 h-4 w-4 text-dark-500" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="input pl-9"
                placeholder={t(
                  'admin.systemNotifications.search',
                  'Поиск по названию или описанию',
                )}
                aria-label={t('admin.systemNotifications.search', 'Поиск')}
              />
            </div>
            <div
              className="flex gap-1 overflow-x-auto pb-1"
              role="tablist"
              aria-label={t('admin.systemNotifications.filters', 'Фильтры уведомлений')}
            >
              {filters.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={filter === item.id}
                  onClick={() => setFilter(item.id)}
                  className={`whitespace-nowrap rounded-md px-3 py-2 text-xs font-medium transition-colors ${filter === item.id ? 'bg-accent-500/15 text-accent-300' : 'text-dark-400 hover:bg-dark-700 hover:text-dark-200'}`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </section>

          {listQuery.isLoading ? (
            <SkeletonGroup className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Skeleton variant="card" count={6} className="h-28 rounded-xl" />
            </SkeletonGroup>
          ) : listQuery.isError ? (
            <div className="rounded-xl border border-error-500/30 bg-error-500/5 p-4 text-sm text-error-300">
              {t('admin.systemNotifications.loadError', 'Не удалось загрузить реестр уведомлений')}
            </div>
          ) : groupedItems.length === 0 ? (
            <div className="rounded-xl border border-dark-700 bg-dark-800 p-8 text-center text-sm text-dark-400">
              {t('admin.systemNotifications.empty', 'По заданным условиям уведомления не найдены.')}
            </div>
          ) : (
            <div className="space-y-5">
              {groupedItems.map(([category, items]) => (
                <section
                  key={category}
                  aria-labelledby={`notifications-${category}`}
                  className="space-y-2"
                >
                  <div className="flex items-center justify-between gap-3 px-1">
                    <h2
                      id={`notifications-${category}`}
                      className="text-xs font-semibold uppercase tracking-wide text-dark-300"
                    >
                      {localized(items[0].category_label, i18n.language, category)}
                    </h2>
                    <span className="font-mono text-2xs text-dark-500">{items.length}</span>
                  </div>
                  <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
                    {items.map((item) => (
                      <NotificationCard
                        key={item.notification_type}
                        item={item}
                        language={i18n.language}
                        onOpen={() =>
                          navigate(
                            `/admin/system-notifications/${encodeURIComponent(item.notification_type)}`,
                          )
                        }
                        onToggle={(enabled) =>
                          toggleMutation.mutate({
                            notificationType: item.notification_type,
                            enabled,
                          })
                        }
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </main>
  );
}
