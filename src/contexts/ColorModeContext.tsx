import React, {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useMemo,
  type ReactNode
} from 'react';
import { useLocalStorage } from '../hooks/useLocalStorage';
import { THEME_COLORS } from './themeColors';

type ColorMode = 'light' | 'dark';

interface ColorModeContextValue {
  colorMode: ColorMode;
  setColorMode: (mode: ColorMode) => void;
  toggleColorMode: () => void;
}

const ColorModeContext = createContext<ColorModeContextValue | undefined>(undefined);

export function useColorMode() {
  const context = useContext(ColorModeContext);
  if (context === undefined) {
    throw new Error('useColorMode must be used within a ColorModeProvider');
  }
  return context;
}

interface ColorModeProviderProps {
  children: ReactNode;
}

export function ColorModeProvider({ children }: ColorModeProviderProps) {
  const [colorMode, setColorMode] = useLocalStorage<ColorMode | undefined>('color-mode', undefined);

  useEffect(() => {
    const mode =
      colorMode ?? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

    if (mode === 'dark') {
      document.documentElement.classList.add('dark');
      document.documentElement.classList.remove('light');
    } else {
      document.documentElement.classList.add('light');
      document.documentElement.classList.remove('dark');
    }
    document
      .querySelectorAll('meta[name="theme-color"]')
      .forEach((meta) => meta.setAttribute('content', THEME_COLORS[mode]));

    if (colorMode === undefined) {
      setColorMode(mode);
    }
  }, [colorMode, setColorMode]);

  const toggleColorMode = useCallback(() => {
    setColorMode(colorMode === 'dark' ? 'light' : 'dark');
  }, [colorMode, setColorMode]);

  const value = useMemo(
    () => ({
      colorMode: colorMode ?? 'light',
      setColorMode,
      toggleColorMode
    }),
    [colorMode, setColorMode, toggleColorMode]
  );

  return (
    <>
      <script
        dangerouslySetInnerHTML={{
          __html: `
            const savedSettings = localStorage.getItem('color-mode');
            if (savedSettings !== null) {
              document.documentElement.classList.add(savedSettings === '"dark"' ? 'dark' : 'light');
            } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
              document.documentElement.classList.add('dark');
              localStorage.setItem("color-mode", '"dark"');
            } else {
              document.documentElement.classList.add('light');
            }
            document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
              meta.content = document.documentElement.classList.contains('dark')
                ? '${THEME_COLORS.dark}'
                : '${THEME_COLORS.light}';
            });
          `
        }}
      />
      <ColorModeContext.Provider value={value}>{children}</ColorModeContext.Provider>
    </>
  );
}
