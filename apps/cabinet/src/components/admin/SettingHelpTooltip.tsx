import { useTranslation } from 'react-i18next';
import type { SettingDefinition } from '../../api/adminSettings';
import { InfoIcon } from '@/components/icons';
import { Tooltip, TooltipContent, TooltipTrigger } from '../primitives/Tooltip';
import { stripHtml } from './utils';

interface SettingHelpTooltipProps {
  setting: SettingDefinition;
  displayName: string;
}

export function SettingHelpTooltip({ setting, displayName }: SettingHelpTooltipProps) {
  const { t } = useTranslation();
  const hint = setting.hint;
  const description = hint?.description ? stripHtml(hint.description) : '';
  const details = [
    { label: t('admin.settings.format'), value: hint?.format },
    { label: t('admin.settings.example'), value: hint?.example },
    { label: t('admin.settings.dependsOn'), value: hint?.dependencies },
    { label: t('admin.settings.warning'), value: hint?.warning, warning: true },
  ].filter((detail) => Boolean(detail.value));

  return (
    <Tooltip delayDuration={200}>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={t('admin.settings.helpFor', { name: displayName })}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-dark-500 transition-colors hover:bg-dark-700/60 hover:text-accent-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500"
        >
          <InfoIcon className="h-4 w-4" />
        </button>
      </TooltipTrigger>
      <TooltipContent
        side="top"
        align="start"
        className="max-h-[70vh] w-[calc(100vw-2rem)] max-w-sm overflow-y-auto p-4 text-left"
      >
        <div className="space-y-3">
          <div>
            <p className="text-sm font-semibold text-dark-100">{displayName}</p>
            <code className="mt-1 block break-all font-mono text-[11px] text-dark-400">
              {setting.key}
            </code>
          </div>
          {description && <p className="text-xs leading-relaxed text-dark-300">{description}</p>}
          {details.map(({ label, value, warning }) => (
            <div key={label}>
              <p
                className={`mb-1 text-[10px] font-semibold uppercase tracking-wide ${warning ? 'text-warning-400' : 'text-dark-400'}`}
              >
                {label}
              </p>
              <p
                className={`whitespace-pre-wrap break-words text-xs leading-relaxed ${warning ? 'text-warning-300' : 'text-dark-200'}`}
              >
                {value}
              </p>
            </div>
          ))}
        </div>
      </TooltipContent>
    </Tooltip>
  );
}
