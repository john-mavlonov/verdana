import { lazy, Suspense } from 'react';
import { useSearchParams } from 'react-router';

import { PageSkeleton } from '@/components/ui/skeleton';
import { useLiteMode } from '@/hooks/useLiteMode';

const SubscriptionFull = lazy(() => import('./Subscription'));
const SubscriptionLite = lazy(() => import('./SubscriptionLite'));

/**
 * Развилка страницы подписки.
 *
 * Оба экрана ленивые: полная страница — самый большой файл кабинета, и тащить
 * её в чанк тому, кто её не увидит, незачем.
 *
 * `?full=1` принудительно открывает полную компоновку страницы подписки,
 * даже когда оператор включил компактный режим. Настройки управления доступны
 * и в компактном экране; полная версия показывает подробную сводку карточки.
 */
export default function SubscriptionScreen() {
  const { lite } = useLiteMode();
  const [searchParams] = useSearchParams();
  const forceFull = searchParams.get('full') === '1';

  return (
    <Suspense fallback={<PageSkeleton />}>
      {lite && !forceFull ? <SubscriptionLite /> : <SubscriptionFull />}
    </Suspense>
  );
}
