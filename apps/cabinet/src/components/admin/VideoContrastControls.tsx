import type { VideoBackgroundInfo } from '@/api/branding';
import { Toggle } from './Toggle';

/** New video-only settings. Nothing is applied unless explicitly enabled. */
export const DEFAULT_VIDEO_CONTRAST = {
  contrast_text: '#FFF4F6',
  contrast_muted: '#E2C7CD',
  contrast_action_bg: '#32151F',
  contrast_action_text: '#FFF4F6',
  contrast_card_bg: '#231117',
  contrast_badge_bg: '#FFE4A3',
  contrast_badge_text: '#352400',
} as const;

export type VideoContrastKey = keyof typeof DEFAULT_VIDEO_CONTRAST;
export type ContrastChanges = Partial<Pick<VideoBackgroundInfo,
  'contrast_enabled' | VideoContrastKey
>>;

interface Props {
  data: VideoBackgroundInfo;
  disabled: boolean;
  onUpdate: (changes: ContrastChanges) => void;
}

const FIELDS: { key: VideoContrastKey; label: string; description: string }[] = [
  { key: 'contrast_text', label: 'Заголовки поверх видео', description: 'Главная, поддержка, подписки и вход' },
  { key: 'contrast_muted', label: 'Подписи и даты поверх видео', description: 'Второстепенная информация и подписи вложений' },
  { key: 'contrast_action_bg', label: 'Фон вторичной кнопки', description: 'Manage all, Buy another и другие вторичные действия' },
  { key: 'contrast_action_text', label: 'Текст вторичной кнопки', description: 'Должен читаться поверх выбранного фона кнопки' },
  { key: 'contrast_card_bg', label: 'Подложка сообщений поддержки', description: 'Защищает текст от ярких кадров видео' },
  { key: 'contrast_badge_bg', label: 'Фон бейджа «Рекомендуем»', description: 'Подбирайте совместно с цветом текста бейджа' },
  { key: 'contrast_badge_text', label: 'Текст бейджа «Рекомендуем»', description: 'Должен быть контрастен на выбранном фоне бейджа' },
];

export function VideoContrastControls({ data, disabled, onUpdate }: Props) {
  const active = data.contrast_enabled === true;
  return (
    <section className="space-y-4 rounded-xl border border-dark-600/50 bg-dark-900/35 p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h5 className="font-semibold text-dark-100">Читаемость поверх видео</h5>
          <p className="mt-1 text-xs leading-5 text-dark-400">
            Дополнительные цвета применяются только при включённом видеофоне.
            Выключи переключатель — исходные стили кабинета восстановятся без изменения темы,
            фона, выбранных цветов или настроек базы.
          </p>
        </div>
        <Toggle
          checked={active}
          aria-label="Включить контрастность поверх видео"
          onChange={() => onUpdate({ contrast_enabled: !active })}
          disabled={disabled}
        />
      </div>
      <div className="flex flex-col gap-3">
        {FIELDS.map(({ key, label, description }) => {
          const value = data[key] || DEFAULT_VIDEO_CONTRAST[key];
          return (
            <div key={key} className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <label htmlFor={`video-contrast-${key}`} className="block text-sm text-dark-200">
                  {label}
                </label>
                <p className="text-xs leading-5 text-dark-400">{description}</p>
                <code className="text-[11px] text-dark-400">{value}</code>
              </div>
              <input
                id={`video-contrast-${key}`}
                type="color"
                value={value}
                onChange={(event) => onUpdate({ [key]: event.target.value } as ContrastChanges)}
                disabled={disabled || !active}
                className="h-11 w-14 shrink-0 cursor-pointer rounded-lg border border-dark-600 bg-dark-700 p-1 disabled:cursor-not-allowed disabled:opacity-50"
              />
            </div>
          );
        })}
      </div>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onUpdate({ contrast_enabled: false, ...DEFAULT_VIDEO_CONTRAST })}
        className="min-h-11 rounded-lg border border-dark-600 px-4 py-2 text-sm text-dark-200 transition-colors hover:bg-dark-700 disabled:opacity-50"
      >
        Сбросить контрастность и вернуть исходное оформление
      </button>
      <p className="text-xs leading-5 text-dark-400">
        Сброс отключает только дополнительную систему контрастности.
        Исходная светлая/тёмная тема и затемнение видео не изменяются.
      </p>
    </section>
  );
}
