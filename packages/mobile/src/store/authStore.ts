import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';
import { refreshAccessToken, revokeToken, type HamAuthTokens } from '@/auth/hamauth';

export type RefreshResult = 'refreshed' | 'rejected' | 'unreachable';

interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  userEmail: string | null;
  userName: string | null;
  setTokens: (tokens: HamAuthTokens, userInfo?: { email: string; name?: string }) => Promise<void>;
  loadTokens: () => Promise<void>;
  logout: () => Promise<void>;
  refreshAccessToken: () => Promise<RefreshResult>;
}

const STORAGE_KEYS = {
  ACCESS_TOKEN: 'access_token',
  REFRESH_TOKEN: 'refresh_token',
  USER_EMAIL: 'user_email',
  USER_NAME: 'user_name',
  TOKEN_EXPIRY: 'token_expiry'
};

const REFUSED_REFRESH_CODES = new Set([
  'invalid_grant',
  'invalid_client',
  'invalid_request',
  'unauthorized_client'
]);

const SIGNED_OUT = {
  accessToken: null,
  refreshToken: null,
  isAuthenticated: false,
  isLoading: false,
  userEmail: null,
  userName: null
};

const storeTokens = async (tokens: HamAuthTokens) => {
  await SecureStore.setItemAsync(STORAGE_KEYS.ACCESS_TOKEN, tokens.accessToken);
  if (tokens.refreshToken) {
    await SecureStore.setItemAsync(STORAGE_KEYS.REFRESH_TOKEN, tokens.refreshToken);
  }
  if (tokens.expiresIn) {
    const expiryTime = Date.now() + tokens.expiresIn * 1000;
    await SecureStore.setItemAsync(STORAGE_KEYS.TOKEN_EXPIRY, expiryTime.toString());
  }
};

const clearStoredTokens = () =>
  Promise.all(Object.values(STORAGE_KEYS).map((key) => SecureStore.deleteItemAsync(key)));

let pendingRefresh: Promise<RefreshResult> | null = null;

export const useAuthStore = create<AuthState>((set, get) => ({
  accessToken: null,
  refreshToken: null,
  isAuthenticated: false,
  isLoading: true, // Start as loading until we check SecureStore
  userEmail: null,
  userName: null,

  setTokens: async (tokens: HamAuthTokens, userInfo?: { email: string; name?: string }) => {
    await storeTokens(tokens);

    if (userInfo) {
      await SecureStore.setItemAsync(STORAGE_KEYS.USER_EMAIL, userInfo.email);
      if (userInfo.name) {
        await SecureStore.setItemAsync(STORAGE_KEYS.USER_NAME, userInfo.name);
      }
    }

    set({
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken || null,
      isAuthenticated: true,
      isLoading: false,
      userEmail: userInfo?.email || null,
      userName: userInfo?.name || null
    });
  },

  loadTokens: async () => {
    try {
      const [accessToken, refreshToken, userEmail, userName, tokenExpiry] = await Promise.all([
        SecureStore.getItemAsync(STORAGE_KEYS.ACCESS_TOKEN),
        SecureStore.getItemAsync(STORAGE_KEYS.REFRESH_TOKEN),
        SecureStore.getItemAsync(STORAGE_KEYS.USER_EMAIL),
        SecureStore.getItemAsync(STORAGE_KEYS.USER_NAME),
        SecureStore.getItemAsync(STORAGE_KEYS.TOKEN_EXPIRY)
      ]);

      const isExpired = tokenExpiry ? Date.now() > parseInt(tokenExpiry, 10) : false;
      if (!accessToken || (isExpired && !refreshToken)) {
        set(SIGNED_OUT);
        return;
      }

      set({
        accessToken,
        refreshToken,
        isAuthenticated: true,
        isLoading: false,
        userEmail,
        userName
      });

      if (isExpired) void get().refreshAccessToken();
    } catch (error) {
      console.error('[AuthStore] Failed to load tokens:', error);
      set(SIGNED_OUT);
    }
  },

  refreshAccessToken: () => {
    const refresh = async (): Promise<RefreshResult> => {
      const { refreshToken: storedRefreshToken } = get();
      if (!storedRefreshToken) return 'rejected';

      try {
        const tokens = await refreshAccessToken(storedRefreshToken);
        await storeTokens(tokens);
        set({
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken || storedRefreshToken,
          isAuthenticated: true,
          isLoading: false
        });
        return 'refreshed';
      } catch (error) {
        const { code = '' } = error as { code?: string };
        return REFUSED_REFRESH_CODES.has(code) ? 'rejected' : 'unreachable';
      }
    };

    pendingRefresh ??= refresh().finally(() => {
      pendingRefresh = null;
    });
    return pendingRefresh;
  },

  logout: async () => {
    const { accessToken, refreshToken: storedRefreshToken } = get();

    // Attempt to revoke tokens
    if (accessToken) {
      await revokeToken(accessToken);
    }
    if (storedRefreshToken) {
      await revokeToken(storedRefreshToken);
    }

    await clearStoredTokens();
    set(SIGNED_OUT);
  }
}));

// Helper function for API client
export const getStoredAccessToken = async (): Promise<string | null> => {
  try {
    return await SecureStore.getItemAsync(STORAGE_KEYS.ACCESS_TOKEN);
  } catch (error) {
    console.error('[AuthStore] Failed to read the access token:', error);
    return null;
  }
};
