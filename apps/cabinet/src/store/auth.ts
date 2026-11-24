import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { CampaignBonusInfo, RegisterResponse, User } from '../types';
import { isBackendUnavailableError } from '../api/health';
import { authApi, InvalidDeepLinkAuthResponseError } from '../api/auth';
import { apiClient } from '../api/client';
import {
  captureCampaignFromUrl,
  consumeCampaignSlug,
  getPendingCampaignSlug,
} from '../utils/campaign';
import {
  captureReferralFromUrl,
  consumeReferralCode,
  getPendingReferralCode,
} from '../utils/referral';
import {
  tokenStorage,
  isTokenValid,
  tokenRefreshManager,
  restoreRefreshTokenFromCloud,
} from '../utils/token';
import { usePermissionStore } from './permissions';
import { safeLocal } from '../utils/safeStorage';

export interface TelegramWidgetData {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  auth_date: number;
  hash: string;
}

interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isAdmin: boolean;
  pendingCampaignBonus: CampaignBonusInfo | null;

  setTokens: (accessToken: string, refreshToken: string) => void;
  setUser: (user: User) => void;
  setIsAdmin: (isAdmin: boolean) => void;
  clearCampaignBonus: () => void;
  logout: () => void;
  initialize: () => Promise<void>;
  refreshUser: () => Promise<void>;
  checkAdminStatus: () => Promise<void>;
  loginWithTelegram: (initData: string, acceptedLegalDocuments?: string[]) => Promise<void>;
  loginWithTelegramWidget: (
    data: TelegramWidgetData,
    acceptedLegalDocuments?: string[],
  ) => Promise<void>;
  loginWithTelegramOIDC: (idToken: string, acceptedLegalDocuments?: string[]) => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  loginWithOAuth: (
    provider: string,
    code: string,
    state: string,
    deviceId?: string | null,
  ) => Promise<void>;
  loginWithDeepLink: (token: string, campaignSlug?: string | null) => Promise<void>;
  registerWithEmail: (
    email: string,
    password: string,
    firstName?: string,
    referralCode?: string,
    acceptedLegalDocuments?: string[],
  ) => Promise<RegisterResponse>;
}

const initState = {
  promise: null as Promise<void> | null,
  isInitializing: false,
  isInitialized: false,
};

let authRevision = 0;
let deepLinkLoginInFlight: { token: string; promise: Promise<void> } | null = null;
const consumedDeepLinkTokens = new Set<string>();

function logDeepLinkAuthStage(stage: string): void {
  console.info('[auth:telegram-bot]', stage);
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      accessToken: null,
      refreshToken: null,
      user: null,
      isAuthenticated: false,
      isLoading: true,
      isAdmin: false,
      pendingCampaignBonus: null,

      clearCampaignBonus: () => set({ pendingCampaignBonus: null }),

      setTokens: (accessToken, refreshToken) => {
        if (!accessToken || !refreshToken) {
          throw new Error('Invalid tokens: cannot store empty credentials');
        }
        tokenStorage.setTokens(accessToken, refreshToken);
        authRevision += 1;
        set({
          accessToken,
          refreshToken,
          isAuthenticated: true,
          isLoading: false,
        });
      },

      setUser: (user) => {
        set({ user });
      },

      setIsAdmin: (isAdmin) => {
        set({ isAdmin });
      },

      logout: () => {
        authRevision += 1;
        const refreshToken = tokenStorage.getRefreshToken();
        if (refreshToken) {
          authApi.logout(refreshToken).catch(() => {});
        }
        tokenStorage.clearTokens();
        usePermissionStore.getState().reset();
        set({
          accessToken: null,
          refreshToken: null,
          user: null,
          isAuthenticated: false,
          isLoading: false,
          isAdmin: false,
        });
      },

      checkAdminStatus: async () => {
        const revision = authRevision;
        try {
          const token = tokenStorage.getAccessToken();
          if (!token || !isTokenValid(token)) {
            set({ isAdmin: false });
            usePermissionStore.getState().reset();
            return;
          }
          const response = await apiClient.get<{ is_admin: boolean }>('/cabinet/auth/me/is-admin');
          if (revision !== authRevision) return;
          set({ isAdmin: response.data.is_admin });
          if (response.data.is_admin) {
            await usePermissionStore.getState().fetchPermissions();
          } else {
            usePermissionStore.getState().reset();
          }
        } catch {
          if (revision !== authRevision) return;
          logDeepLinkAuthStage('admin-check-unavailable');
          set({ isAdmin: false });
          usePermissionStore.getState().reset();
        }
      },

      refreshUser: async () => {
        try {
          const user = await authApi.getMe();
          set({ user });
        } catch {}
      },

      initialize: async () => {
        if (initState.isInitialized) {
          return;
        }

        if (initState.isInitializing && initState.promise) {
          return initState.promise;
        }

        // Three identical state shapes appeared inline 6 times — extract them
        // here (closure-scoped to keep auth state internal). Behaviour is
        // byte-for-byte identical to the previous inline blocks; the only
        // change is that mistypes can't drift between branches.
        // accessToken is typed `string | null` to match the previous inline
        // set() shape and AuthState's field; in practice it's only called
        // along the post-isTokenValid / post-refresh branches where the
        // value is guaranteed non-null at runtime.
        const initializationRevision = authRevision;
        const isSuperseded = (): boolean => initializationRevision !== authRevision;
        const applySession = (
          accessToken: string | null,
          refreshTokenValue: string,
          user: User,
        ): void => {
          if (isSuperseded()) return;
          set({
            accessToken,
            refreshToken: refreshTokenValue,
            user,
            isAuthenticated: true,
            isLoading: false,
          });
        };
        const clearSession = (): void => {
          if (isSuperseded()) return;
          tokenStorage.clearTokens();
          set({
            accessToken: null,
            refreshToken: null,
            user: null,
            isAuthenticated: false,
            isLoading: false,
          });
        };

        let retryableFailure = false;
        const keepSessionForRetry = (): void => {
          if (isSuperseded()) return;
          retryableFailure = true;
          set({ isLoading: false });
        };

        initState.isInitializing = true;
        initState.promise = (async () => {
          try {
            set({ isLoading: true });

            tokenStorage.migrateFromLocalStorage();

            const accessToken = tokenStorage.getAccessToken();
            let refreshToken = tokenStorage.getRefreshToken();

            if (!refreshToken) {
              // localStorage may have been wiped by the Telegram WebView; try to
              // recover the refresh token from Telegram CloudStorage before giving up.
              refreshToken = await restoreRefreshTokenFromCloud();
              if (isSuperseded()) return;
              if (!refreshToken) {
                set({ isLoading: false, isAuthenticated: false });
                return;
              }
            }

            if (!isTokenValid(accessToken)) {
              const newToken = await tokenRefreshManager.refreshAccessToken();
              if (isSuperseded()) return;
              if (newToken) {
                const user = await authApi.getMe();
                if (isSuperseded()) return;
                await get().checkAdminStatus();
                if (isSuperseded()) return;
                applySession(newToken, refreshToken, user);
              } else if (
                tokenRefreshManager.lastFailureWasTransport ||
                tokenRefreshManager.lastFailureWasPersistence
              ) {
                // Backend unreachable, not a rejected token — keep the session
                // (don't wipe tokens) so the ServiceUnavailableScreen can resume
                // once the backend returns. Just stop the bootstrap loader.
                keepSessionForRetry();
              } else {
                clearSession();
              }
              return;
            }

            try {
              const user = await authApi.getMe();
              if (isSuperseded()) return;
              await get().checkAdminStatus();
              if (isSuperseded()) return;
              applySession(accessToken, refreshToken, user);
            } catch (error) {
              if (isSuperseded()) return;
              if (isBackendUnavailableError(error)) throw error;
              const newToken = await tokenRefreshManager.refreshAccessToken();
              if (isSuperseded()) return;
              if (newToken) {
                try {
                  const user = await authApi.getMe();
                  if (isSuperseded()) return;
                  await get().checkAdminStatus();
                  if (isSuperseded()) return;
                  applySession(newToken, refreshToken, user);
                } catch (error) {
                  if (isSuperseded()) return;
                  if (isBackendUnavailableError(error)) throw error;
                  clearSession();
                }
              } else if (
                tokenRefreshManager.lastFailureWasTransport ||
                tokenRefreshManager.lastFailureWasPersistence
              ) {
                // Backend unreachable, not a rejected token — keep the session
                // (don't wipe tokens) so the ServiceUnavailableScreen can resume
                // once the backend returns. Just stop the bootstrap loader.
                keepSessionForRetry();
              } else {
                clearSession();
              }
            }
          } catch (error) {
            if (isSuperseded()) return;
            // A profile request may fail after a successful refresh as well.
            // Keep credentials and allow recovery to rerun the incomplete boot.
            if (isBackendUnavailableError(error)) {
              keepSessionForRetry();
            } else {
              throw error;
            }
          } finally {
            initState.isInitializing = false;
            initState.isInitialized = !retryableFailure;
            initState.promise = null;
          }
        })();

        return initState.promise;
      },

      loginWithTelegram: async (initData, acceptedLegalDocuments) => {
        const campaignSlug = getPendingCampaignSlug();
        const referralCode = getPendingReferralCode();
        const response = await authApi.loginTelegram(
          initData,
          campaignSlug,
          referralCode,
          acceptedLegalDocuments,
        );
        // Clear only after successful auth — retry keeps the slugs
        consumeCampaignSlug();
        consumeReferralCode();
        tokenStorage.setTokens(response.access_token, response.refresh_token);
        authRevision += 1;
        set({
          accessToken: response.access_token,
          refreshToken: response.refresh_token,
          user: response.user,
          isAuthenticated: true,
          isLoading: false,
          pendingCampaignBonus: response.campaign_bonus || null,
        });
        await get().checkAdminStatus();
      },

      loginWithTelegramWidget: async (data, acceptedLegalDocuments) => {
        const campaignSlug = getPendingCampaignSlug();
        const referralCode = getPendingReferralCode();
        const response = await authApi.loginTelegramWidget(
          data,
          campaignSlug,
          referralCode,
          acceptedLegalDocuments,
        );
        consumeCampaignSlug();
        consumeReferralCode();
        tokenStorage.setTokens(response.access_token, response.refresh_token);
        authRevision += 1;
        set({
          accessToken: response.access_token,
          refreshToken: response.refresh_token,
          user: response.user,
          isAuthenticated: true,
          isLoading: false,
          pendingCampaignBonus: response.campaign_bonus || null,
        });
        await get().checkAdminStatus();
      },

      loginWithTelegramOIDC: async (idToken, acceptedLegalDocuments) => {
        const campaignSlug = getPendingCampaignSlug();
        const referralCode = getPendingReferralCode();
        const response = await authApi.loginTelegramOIDC(
          idToken,
          campaignSlug,
          referralCode,
          acceptedLegalDocuments,
        );
        consumeCampaignSlug();
        consumeReferralCode();
        tokenStorage.setTokens(response.access_token, response.refresh_token);
        authRevision += 1;
        set({
          accessToken: response.access_token,
          refreshToken: response.refresh_token,
          user: response.user,
          isAuthenticated: true,
          isLoading: false,
          pendingCampaignBonus: response.campaign_bonus || null,
        });
        await get().checkAdminStatus();
      },

      loginWithEmail: async (email, password) => {
        const campaignSlug = getPendingCampaignSlug();
        const referralCode = getPendingReferralCode();
        const response = await authApi.loginEmail(email, password, campaignSlug, referralCode);
        consumeCampaignSlug();
        consumeReferralCode();
        tokenStorage.setTokens(response.access_token, response.refresh_token);
        authRevision += 1;
        set({
          accessToken: response.access_token,
          refreshToken: response.refresh_token,
          user: response.user,
          isAuthenticated: true,
          isLoading: false,
          pendingCampaignBonus: response.campaign_bonus || null,
        });
        await get().checkAdminStatus();
      },

      loginWithOAuth: async (provider, code, state, deviceId) => {
        const campaignSlug = getPendingCampaignSlug();
        const referralCode = getPendingReferralCode();
        const response = await authApi.oauthCallback(
          provider,
          code,
          state,
          deviceId,
          campaignSlug,
          referralCode,
        );
        consumeCampaignSlug();
        consumeReferralCode();
        tokenStorage.setTokens(response.access_token, response.refresh_token);
        authRevision += 1;
        set({
          accessToken: response.access_token,
          refreshToken: response.refresh_token,
          user: response.user,
          isAuthenticated: true,
          isLoading: false,
          pendingCampaignBonus: response.campaign_bonus || null,
        });
        await get().checkAdminStatus();
      },

      loginWithDeepLink: async (token, campaignSlug) => {
        if (consumedDeepLinkTokens.has(token)) {
          const currentAccessToken = tokenStorage.getAccessToken();
          if (get().isAuthenticated && isTokenValid(currentAccessToken)) return;
          throw new Error('This one-time Telegram login link has already been used');
        }
        if (deepLinkLoginInFlight?.token === token) {
          return deepLinkLoginInFlight.promise;
        }

        const loginPromise = (async () => {
          logDeepLinkAuthStage('poll-started');
          const response = await authApi.pollDeepLinkToken(token, campaignSlug);
          if (
            !response.access_token ||
            !isTokenValid(response.access_token) ||
            !response.refresh_token?.trim() ||
            !response.user ||
            !Number.isSafeInteger(response.user.id) ||
            response.user.id <= 0
          ) {
            throw new InvalidDeepLinkAuthResponseError();
          }

          if (consumedDeepLinkTokens.size >= 32) {
            const oldestToken = consumedDeepLinkTokens.values().next().value;
            if (oldestToken) consumedDeepLinkTokens.delete(oldestToken);
          }
          consumedDeepLinkTokens.add(token);

          tokenStorage.setTokens(response.access_token, response.refresh_token);
          authRevision += 1;
          usePermissionStore.getState().reset();
          set({
            accessToken: response.access_token,
            refreshToken: response.refresh_token,
            user: response.user,
            isAuthenticated: true,
            isLoading: false,
            isAdmin: false,
            pendingCampaignBonus: response.campaign_bonus || null,
          });
          logDeepLinkAuthStage('session-persisted');
          await get().checkAdminStatus();
        })();

        deepLinkLoginInFlight = { token, promise: loginPromise };
        try {
          await loginPromise;
        } finally {
          if (deepLinkLoginInFlight?.promise === loginPromise) {
            deepLinkLoginInFlight = null;
          }
        }
      },

      registerWithEmail: async (
        email,
        password,
        firstName,
        referralCode,
        acceptedLegalDocuments,
      ) => {
        const code = referralCode || getPendingReferralCode() || undefined;
        const campaignSlug = getPendingCampaignSlug() || undefined;
        const response = await authApi.registerEmailStandalone({
          email,
          password,
          first_name: firstName,
          language: navigator.language.split('-')[0] || 'ru',
          referral_code: code,
          campaign_slug: campaignSlug,
          accepted_legal_documents: acceptedLegalDocuments,
        });
        consumeReferralCode();
        return response;
      },
    }),
    {
      name: 'cabinet-auth',
      // Дефолт persist ходит в голый localStorage. createJSONStorage ловит только
      // БРОСОК геттера (заблокированное хранилище деградирует штатно), но не
      // случай, когда глобала попросту нет: тогда он строит хранилище поверх
      // undefined и роняет TypeError на каждом set(). Ровно так ведёт себя node
      // 25+ под jsdom и часть встроенных вебвью. Явный safeLocal это закрывает.
      // Тонкая обёртка, а не safeLocal напрямую: StateStorage у zustand выводит
      // generic из setItem, и boolean оттуда потребовал бы boolean и от removeItem.
      storage: createJSONStorage(() => ({
        getItem: (name) => safeLocal.getItem(name),
        setItem: (name, value) => {
          safeLocal.setItem(name, value);
        },
        removeItem: (name) => {
          safeLocal.removeItem(name);
        },
      })),
      partialize: (state) => ({
        user: state.user,
      }),
    },
  ),
);

captureCampaignFromUrl();
captureReferralFromUrl();

// Note: initialize() is kicked off from main.tsx after the Telegram SDK is set up,
// so CloudStorage-backed token recovery can run during bootstrap.
