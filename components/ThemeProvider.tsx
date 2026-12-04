'use client';
import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { getStoredTheme, applyTheme } from '@/lib/theme';

type Theme = 'dark' | 'light';
interface ThemeContextValue { theme: Theme; toggleTheme: () => void; }

const ThemeCtx = createContext<ThemeContextValue>({ theme: 'light', toggleTheme: () => {} });
export const useTheme = () => useContext(ThemeCtx);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>('light');
  useEffect(() => {
    const stored = getStoredTheme();
    setTheme(stored);
    applyTheme(stored);
  }, []);

  const toggle = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.classList.add('theme-switching');
    setTheme(next);
    applyTheme(next);
    requestAnimationFrame(() => document.documentElement.classList.remove('theme-switching'));
  };
  
  return <ThemeCtx.Provider value={{ theme, toggleTheme: toggle }}>{children}</ThemeCtx.Provider>;
}
