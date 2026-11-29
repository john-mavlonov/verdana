import { Link, useLocation } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { useAuthStore } from '@/store/auth';
import {
  brandingApi,
  getCachedBranding,
  setCachedBranding,
  preloadLogo,
  isLogoPreloaded,
} from '@/api/branding';
import { cn } from '@/lib/utils';
import { BrandName } from '@/components/BrandName';
import TicketNotificationBell from '@/components/TicketNotificationBell';

import type { TelegramPlatform } from '@/hooks/useTelegramSDK';

const FALLBACK_NAME = import.meta.env.VITE_APP_NAME || 'Cabinet';
const FALLBACK_LOGO = import.meta.env.VITE_APP_LOGO || 'V';

interface AppHeaderProps {
  isFullscreen: boolean;
  safeAreaInset: { top: number; bottom: number; left: number; right: number };
  contentSafeAreaInset: { top: number; bottom: number; left: number; right: number };
  telegramPlatform?: TelegramPlatform;
}

export function AppHeader({
  isFullscreen,
  safeAreaInset,
  contentSafeAreaInset,
  telegramPlatform,
}: AppHeaderProps) {
  const location = useLocation();
  const isAdmin = useAuthStore((state) => state.isAdmin);
  const [logoLoaded, setLogoLoaded] = useState(() => isLogoPreloaded());

  const { data: branding } = useQuery({
    queryKey: ['branding'],
    queryFn: async () => {
      const data = await brandingApi.getBranding();
      setCachedBranding(data);
      await preloadLogo(data);
      return data;
    },
    initialData: getCachedBranding() ?? undefined,
    initialDataUpdatedAt: 0,
    staleTime: 60000,
    refetchOnWindowFocus: true,
    retry: 1,
  });

  const appName = branding ? branding.name : FALLBACK_NAME;
  const logoLetter = branding?.logo_letter || FALLBACK_LOGO;
  const hasCustomLogo = branding?.has_custom_logo || false;
  const logoEnabled = branding?.logo_enabled !== false;
  const fontFamily = branding?.font_family || 'inherit';
  const logoUrl = branding ? brandingApi.getLogoUrl(branding) : null;

  return (
    <header
      className="glass app-mobile-header fixed left-0 right-0 top-0 z-50 border-b border-dark-800/30 shadow-none lg:hidden"
      style={{
        paddingTop: isFullscreen
          ? `${Math.max(safeAreaInset.top, contentSafeAreaInset.top) + (telegramPlatform === 'android' ? 48 : 45)}px`
          : 'env(safe-area-inset-top, 0px)',
      }}
    >
      <div className="mx-auto w-full pl-[max(1rem,env(safe-area-inset-left,0px))] pr-[max(1rem,env(safe-area-inset-right,0px))]">
        <div className="flex h-16 items-center justify-between">
          <Link to="/" className={cn('flex min-w-0 items-center', logoEnabled ? 'gap-3' : 'gap-0')}>
            {logoEnabled && (
              <div className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-dark-800/70">
                <span
                  className={cn(
                    'absolute text-base font-semibold text-accent-400 transition-opacity duration-200',
                    hasCustomLogo && logoLoaded ? 'opacity-0' : 'opacity-100',
                  )}
                >
                  {logoLetter}
                </span>
                {hasCustomLogo && logoUrl && (
                  <img
                    src={logoUrl}
                    alt={appName || 'Logo'}
                    className={cn(
                      'absolute h-full w-full object-contain transition-opacity duration-200',
                      logoLoaded ? 'opacity-100' : 'opacity-0',
                    )}
                    onLoad={() => setLogoLoaded(true)}
                  />
                )}
              </div>
            )}
            {appName && (
              <BrandName
                name={appName}
                fontFamily={fontFamily}
                className="theme-brand-name truncate text-base font-semibold text-dark-100"
              />
            )}
          </Link>
          <TicketNotificationBell isAdmin={isAdmin && location.pathname.startsWith('/admin')} />
        </div>
      </div>
    </header>
  );
}
