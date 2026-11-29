import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SettingDefinition } from '../../api/adminSettings';
import { InfoIcon } from '@/components/icons';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../primitives/Dialog';
import { stripHtml } from './utils';

interface SettingHelpTooltipProps {
  setting: SettingDefinition;
  displayName: string;
}

const OFFICIAL_DOCS: Record<string, { label: string; url: string }> = {
  MAIN_MENU_MODE: { label: 'Telegram Mini Apps', url: 'https://core.telegram.org/bots/webapps' },
  CONNECT_BUTTON_MODE: { label: 'Telegram Mini Apps', url: 'https://core.telegram.org/bots/webapps' },
  MINIAPP_CUSTOM_URL: { label: 'Telegram Mini Apps', url: 'https://core.telegram.org/bots/webapps' },
  MINIAPP_APP_SHORT_NAME: { label: 'Telegram Mini Apps', url: 'https://core.telegram.org/bots/webapps' },
  MENU_BUTTON_WEBAPP_ENABLED: { label: 'Telegram — кнопка меню', url: 'https://core.telegram.org/bots/webapps' },
  MENU_BUTTON_WEBAPP_URL: { label: 'Telegram — кнопка меню', url: 'https://core.telegram.org/bots/webapps' },
  MENU_BUTTON_WEBAPP_TEXT: { label: 'Telegram — кнопка меню', url: 'https://core.telegram.org/bots/webapps' },
  CABINET_REMNA_SUB_CONFIG: { label: 'Remnawave: подписки', url: 'https://docs.rw/learn-en/quick-start/' },
  SUBSCRIPTION_MIRROR_LINKS: { label: 'Remnawave: Subscription Page', url: 'https://docs.rw/install/remnawave-subscription-page/' },
};

export function SettingHelpTooltip({ setting, displayName }: SettingHelpTooltipProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const hint = setting.hint;
  const description = hint?.description ? stripHtml(hint.description) : '';
  const details = [
    { label: t('admin.settings.format', 'Что вводить'), value: hint?.format },
    { label: t('admin.settings.example', 'Пример заполнения'), value: hint?.example },
    { label: t('admin.settings.dependsOn', 'Связанные настройки'), value: hint?.dependencies },
    { label: t('admin.settings.warning', 'Важно знать'), value: hint?.warning, warning: true },
  ].filter((detail) => Boolean(detail.value && detail.value.trim() && detail.value !== '—'));
  const doc = OFFICIAL_DOCS[setting.key] ||
    (setting.category.key === 'REMNAWAVE'
      ? { label: 'Remnawave: руководство по панели', url: 'https://docs.rw/learn-en/quick-start/' }
      : setting.category.key === 'MINIAPP'
        ? { label: 'Telegram Mini Apps', url: 'https://core.telegram.org/bots/webapps' }
        : undefined);
  const helpId = `setting-help-${setting.key}`;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-controls={helpId}
        aria-expanded={open}
        aria-label={t('admin.settings.helpFor', { name: displayName })}
        onClick={() => setOpen(true)}
        className="flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-lg text-dark-400 transition-colors hover:bg-dark-700/60 hover:text-accent-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500"
      >
        <InfoIcon className="h-[18px] w-[18px]" />
      </button>
      <DialogContent
        id={helpId}
        aria-describedby={`${helpId}-description`}
        className="!max-h-[min(90dvh,780px)] !w-[calc(100vw-1.5rem)] !max-w-lg overflow-y-auto !p-5 sm:!p-6"
      >
        <div className="space-y-5 pr-5">
          <div className="space-y-2">
            <DialogTitle className="pr-3 text-lg leading-tight">{displayName}</DialogTitle>
            <code className="block break-all font-mono text-[11px] text-dark-500">{setting.key}</code>
            <DialogDescription id={`${helpId}-description`} className="whitespace-pre-line text-sm leading-6 text-dark-200">
              {description || 'Описание для этого параметра пока не подготовлено. Проверьте формат значения и связанные настройки ниже.'}
            </DialogDescription>
          </div>
          {setting.choices && setting.choices.length > 0 && (
            <section>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-dark-400">
                Возможные значения
              </h4>
              <div className="space-y-2">
                {setting.choices.map((choice) => (
                  <div key={String(choice.value)} className="rounded-lg bg-dark-800/60 px-3 py-2">
                    <p className="text-sm font-medium text-dark-200">{choice.label}</p>
                    {choice.description && (
                      <p className="mt-1 text-xs leading-5 text-dark-400">{choice.description}</p>
                    )}
                    <code className="mt-1 block break-all text-[11px] text-dark-500">{String(choice.value)}</code>
                  </div>
                ))}
              </div>
            </section>
          )}
          {details.map(({ label, value, warning }) => (
            <section key={label} className={warning ? 'rounded-xl border border-warning-500/25 bg-warning-500/5 p-3' : ''}>
              <h4 className={`mb-1.5 text-xs font-semibold uppercase tracking-wide ${warning ? 'text-warning-400' : 'text-dark-400'}`}>
                {label}
              </h4>
              <p className={`whitespace-pre-line break-words text-sm leading-6 ${warning ? 'text-warning-200' : 'text-dark-200'}`}>
                {value}
              </p>
            </section>
          ))}
          {doc && (
            <a href={doc.url} target="_blank" rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center rounded-lg border border-accent-500/30 bg-accent-500/10 px-4 py-2 text-sm font-medium text-accent-400 hover:bg-accent-500/20">
              Официальная документация: {doc.label} ↗
            </a>
          )}
          <p className="border-t border-dark-700/50 pt-3 text-xs leading-5 text-dark-500">
            Изменение сохраняется в настройках бота. Если параметр зависит от другого, сначала проверьте его значение.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
