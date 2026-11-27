import { useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useSortable } from '@dnd-kit/sortable';
import { PiCaretDown } from 'react-icons/pi';
import { CSS } from '@dnd-kit/utilities';
import { cn } from '../../lib/utils';
import { CheckIcon } from '@/components/icons';
import PaymentMethodImage from '../PaymentMethodImage';
import { GripIcon, TrashIcon } from '../icons/LandingIcons';
import type { AdminLandingPaymentMethod, EditableMethodField } from '../../api/landings';
import type { PaymentMethodSubOptionInfo } from '../../types';

export type MethodWithId = AdminLandingPaymentMethod & { _id: string };

const ChevronDownIcon = ({ open }: { open: boolean }) => (
  <PiCaretDown className={cn('h-5 w-5 transition-transform', open && 'rotate-180')} />
);

interface SortableSelectedMethodProps {
  method: MethodWithId;
  availableSubOptions: PaymentMethodSubOptionInfo[] | null;
  onUpdate: (methodId: string, field: EditableMethodField, value: string | number | null) => void;
  onUploadIcon: (methodId: string, file: File) => Promise<void>;
  onSubOptionsChange: (methodId: string, subOptions: Record<string, boolean>) => void;
  onRemove: (methodId: string) => void;
}

export function SortableSelectedMethodCard({
  method,
  availableSubOptions,
  onUpdate,
  onUploadIcon,
  onSubOptionsChange,
  onRemove,
}: SortableSelectedMethodProps) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [iconUploadPending, setIconUploadPending] = useState(false);
  const [iconUploadError, setIconUploadError] = useState(false);
  const iconFileInputRef = useRef<HTMLInputElement>(null);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: method._id,
  });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 50 : undefined,
    position: isDragging ? 'relative' : undefined,
  };

  const handleIconUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    setIconUploadError(false);
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.svg') || file.size > 256 * 1024) {
      setIconUploadError(true);
      return;
    }

    setIconUploadPending(true);
    try {
      await onUploadIcon(method.method_id, file);
    } catch {
      setIconUploadError(true);
    } finally {
      setIconUploadPending(false);
    }
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        'rounded-lg border',
        isDragging ? 'border-accent-500/50 bg-dark-700' : 'border-dark-700 bg-dark-800/50',
      )}
    >
      <div className="flex items-center gap-2 px-3 py-2">
        <button
          {...attributes}
          {...listeners}
          className="flex-shrink-0 cursor-grab touch-none text-dark-500 hover:text-dark-300 active:cursor-grabbing"
        >
          <GripIcon />
        </button>
        <button onClick={() => setExpanded((v) => !v)} className="min-w-0 flex-1 text-start">
          <span className="block truncate text-sm text-dark-100">{method.display_name}</span>
        </button>
        <button
          onClick={() => setExpanded((v) => !v)}
          className="flex-shrink-0 text-dark-500 hover:text-dark-300"
        >
          <ChevronDownIcon open={expanded} />
        </button>
        <button
          onClick={() => onRemove(method.method_id)}
          className="flex-shrink-0 text-dark-500 hover:text-error-400"
        >
          <TrashIcon />
        </button>
      </div>
      {expanded && (
        <div className="space-y-3 border-t border-dark-700 px-3 py-3">
          <div>
            <label className="mb-1 block text-xs text-dark-500">
              {t('admin.landings.methodDisplayName', 'Display name')}
            </label>
            <input
              type="text"
              value={method.display_name}
              onChange={(e) => onUpdate(method.method_id, 'display_name', e.target.value)}
              className="w-full rounded-lg border border-dark-700 bg-dark-800 px-3 py-1.5 text-sm text-dark-100 outline-none focus:border-accent-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-dark-500">
              {t('admin.landings.methodDescription', 'Description')}
            </label>
            <input
              type="text"
              value={method.description ?? ''}
              onChange={(e) => onUpdate(method.method_id, 'description', e.target.value || null)}
              placeholder={t('admin.landings.methodDescPlaceholder', 'Optional description')}
              className="w-full rounded-lg border border-dark-700 bg-dark-800 px-3 py-1.5 text-sm text-dark-100 outline-none focus:border-accent-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-dark-500">
              {t('admin.landings.methodIconUrl', 'Icon URL')}
            </label>
            <input
              type="text"
              value={method.icon_url ?? ''}
              onChange={(e) => onUpdate(method.method_id, 'icon_url', e.target.value || null)}
              placeholder="https://..."
              className="w-full rounded-lg border border-dark-700 bg-dark-800 px-3 py-1.5 text-sm text-dark-100 outline-none focus:border-accent-500"
            />
            <div className="mt-2 flex items-center gap-3">
              {method.icon_url && (
                <PaymentMethodImage
                  src={method.icon_url}
                  color={method.icon_color}
                  className="h-7 w-7 shrink-0"
                />
              )}
              <input
                ref={iconFileInputRef}
                type="file"
                accept=".svg,image/svg+xml"
                onChange={handleIconUpload}
                className="sr-only"
                aria-label={t('admin.landings.methodIconUpload', 'Upload SVG icon')}
              />
              <button
                type="button"
                onClick={() => iconFileInputRef.current?.click()}
                disabled={iconUploadPending}
                className="rounded-lg border border-dark-700 bg-dark-800 px-3 py-1.5 text-xs text-dark-200 transition-colors hover:border-dark-600 disabled:opacity-50"
              >
                {iconUploadPending
                  ? t('admin.landings.methodIconUploading', 'Uploading…')
                  : t('admin.landings.methodIconUpload', 'Upload SVG icon')}
              </button>
            </div>
            <p className="mt-1 text-xs text-dark-600">
              {t(
                'admin.landings.methodIconUploadHint',
                'SVG only, up to 256 KB. Active content is removed on upload.',
              )}
            </p>
            {iconUploadError && (
              <p role="alert" className="mt-1 text-xs text-error-400">
                {t('admin.landings.methodIconUploadError', 'Could not upload this SVG icon.')}
              </p>
            )}
          </div>
          <div>
            <label
              htmlFor={`payment-icon-color-${method._id}`}
              className="mb-1 block text-xs text-dark-500"
            >
              {t('admin.landings.methodIconColor', 'Icon color')}
            </label>
            <div className="flex items-center gap-3">
              <input
                id={`payment-icon-color-${method._id}`}
                type="color"
                value={method.icon_color ?? '#ffffff'}
                onChange={(event) => onUpdate(method.method_id, 'icon_color', event.target.value)}
                disabled={!method.icon_url}
                className="h-9 w-12 cursor-pointer rounded border border-dark-700 bg-dark-800 p-1 disabled:cursor-not-allowed disabled:opacity-50"
              />
              <button
                type="button"
                onClick={() => onUpdate(method.method_id, 'icon_color', null)}
                disabled={!method.icon_color}
                className="text-xs text-dark-400 underline-offset-2 hover:text-dark-200 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
              >
                {t('admin.landings.methodIconColorReset', 'Reset color')}
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs text-dark-500">
                {t('admin.landings.methodMinAmount', 'Min amount (kopeks)')}
              </label>
              <input
                type="number"
                min={0}
                step={1}
                value={method.min_amount_kopeks ?? ''}
                onChange={(e) =>
                  onUpdate(
                    method.method_id,
                    'min_amount_kopeks',
                    e.target.value ? Math.max(0, Math.floor(Number(e.target.value))) : null,
                  )
                }
                placeholder="—"
                className="w-full rounded-lg border border-dark-700 bg-dark-800 px-3 py-1.5 text-sm text-dark-100 outline-none focus:border-accent-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-dark-500">
                {t('admin.landings.methodMaxAmount', 'Max amount (kopeks)')}
              </label>
              <input
                type="number"
                min={0}
                step={1}
                value={method.max_amount_kopeks ?? ''}
                onChange={(e) =>
                  onUpdate(
                    method.method_id,
                    'max_amount_kopeks',
                    e.target.value ? Math.max(0, Math.floor(Number(e.target.value))) : null,
                  )
                }
                placeholder="—"
                className="w-full rounded-lg border border-dark-700 bg-dark-800 px-3 py-1.5 text-sm text-dark-100 outline-none focus:border-accent-500"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs text-dark-500">
              {t('admin.landings.methodCurrency', 'Currency')}
            </label>
            <input
              type="text"
              value={method.currency ?? ''}
              onChange={(e) => onUpdate(method.method_id, 'currency', e.target.value || null)}
              placeholder="RUB"
              className="w-full rounded-lg border border-dark-700 bg-dark-800 px-3 py-1.5 text-sm text-dark-100 outline-none focus:border-accent-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-dark-500">
              {t('admin.landings.methodReturnUrl', 'Return URL after payment')}
            </label>
            <input
              type="text"
              value={method.return_url ?? ''}
              onChange={(e) => onUpdate(method.method_id, 'return_url', e.target.value || null)}
              placeholder={t(
                'admin.landings.methodReturnUrlPlaceholder',
                'Default: cabinet success page. Use {token} for purchase token',
              )}
              className="w-full rounded-lg border border-dark-700 bg-dark-800 px-3 py-1.5 text-sm text-dark-100 outline-none focus:border-accent-500"
            />
          </div>
          {availableSubOptions && availableSubOptions.length > 0 && (
            <div>
              <label className="mb-1.5 block text-xs text-dark-500">
                {t('admin.landings.methodSubOptions', 'Payment sub-options')}
              </label>
              <div className="flex flex-wrap gap-2">
                {availableSubOptions.map((opt) => {
                  // Missing keys treated as enabled (opt-out model)
                  const enabled = method.sub_options?.[opt.id] !== false;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="checkbox"
                      aria-checked={enabled}
                      onClick={() => {
                        const current =
                          method.sub_options ??
                          Object.fromEntries(availableSubOptions.map((o) => [o.id, true]));
                        onSubOptionsChange(method.method_id, { ...current, [opt.id]: !enabled });
                      }}
                      className={cn(
                        'flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition-colors',
                        enabled
                          ? 'border-accent-500/30 bg-accent-500/10 text-accent-300'
                          : 'border-dark-700 bg-dark-800 text-dark-500',
                      )}
                    >
                      <div
                        aria-hidden="true"
                        className={cn(
                          'flex h-3.5 w-3.5 items-center justify-center rounded',
                          enabled
                            ? 'bg-accent-500 text-on-accent'
                            : 'border border-dark-600 bg-dark-700',
                        )}
                      >
                        {enabled && <CheckIcon className="h-2.5 w-2.5" />}
                      </div>
                      {opt.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
