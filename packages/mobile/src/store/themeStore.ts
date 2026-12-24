import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';

type ThemeMode = 'light' | 'dark' | 'auto';

interface ThemeState {
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  loadThemeMode: () => Promise<void>;
}

const THEME_STORAGE_KEY = 'theme_mode';

export const useThemeStore = create<ThemeState>((set) => ({
  themeMode: 'auto',

  setThemeMode: async (mode: ThemeMode) => {
    try {
      await AsyncStorage.setItem(THEME_STORAGE_KEY, mode);
      set({ themeMode: mode });
    } catch (error) {
      console.error('[ThemeStore] Failed to save theme mode:', error);
    }
  },

  loadThemeMode: async () => {
    try {
      const storedMode = await AsyncStorage.getItem(THEME_STORAGE_KEY);
      if (
        storedMode &&
        (storedMode === 'light' || storedMode === 'dark' || storedMode === 'auto')
      ) {
        set({ themeMode: storedMode as ThemeMode });
      }
    } catch (error) {
      console.error('[ThemeStore] Failed to load theme mode:', error);
    }
  }
}));
