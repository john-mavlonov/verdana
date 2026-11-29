import type { VideoBackgroundInfo } from '@/api/branding';
import { Toggle } from './Toggle';

/** Visibility is opt-in. The colors always come from the existing theme editor. */
export type ContrastChanges = Pick<VideoBackgroundInfo, 'contrast_enabled'>;

interface Props {
  data: VideoBackgroundInfo;
  disabled: boolean;
  onUpdate: (changes: ContrastChanges) => void;
}

export function VideoContrastControls({ data, disabled, onUpdate }: Props) {
  const active = data.contrast_enabled === true;
  return (
    <section className="space-y-4 rounded-xl border border-dark-600/50 bg-dark-900/35 p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h5 className="font-semibold text-dark-100">Читаемость поверх видео</h5>
          <p className="mt-1 text-xs leading-5 text-dark-400">
            Усиливает подложки и границы элементов над видео, но не создаёт
            отдельную цветовую схему. Все цвета берутся из уже существующих
            параметров светлой и тёмной темы в админке.
          </p>
        </div>
        <Toggle
          checked={active}
          aria-label="Включить контрастность поверх видео"
          onChange={() => onUpdate({ contrast_enabled: !active })}
          disabled={disabled}
        />
      </div>
      <button
        type="button"
        disabled={disabled || !active}
        onClick={() => onUpdate({ contrast_enabled: false })}
        className="min-h-11 rounded-lg border border-dark-600 px-4 py-2 text-sm text-dark-200 transition-colors hover:bg-dark-700 disabled:opacity-50"
      >
        Отключить и вернуть обычное оформление
      </button>
      <p className="text-xs leading-5 text-dark-400">
        Режим выключен по умолчанию. Выключение восстанавливает прежнее оформление,
        не меняя цвета темы, видеофон, прозрачность затемнения и данные в базе.
      </p>
    </section>
  );
}
