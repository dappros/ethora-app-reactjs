import createCache from '@emotion/cache';
import { CacheProvider } from '@emotion/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { ReactNode, useEffect, useMemo } from 'react';
import { ToastContainer } from 'react-toastify';
import { prefixer } from 'stylis';
import rtlPlugin from 'stylis-plugin-rtl';
import { isRtlLanguage } from '../constants/languageOptionsConstants';
import { useAppStore } from '../store/useAppStore';
import { applyResolvedUiTheme } from '../utils/uiTheme';
import { useResolvedUiTheme } from './useResolvedUiTheme';

// Applies the resolved theme everywhere the app draws colour from:
//   * the `dark` class on <html>, which swaps the CSS tokens behind the
//     Tailwind palette (index.css);
//   * MUI's palette mode, for the MUI components still in use, and normal
//     case on their buttons;
//   * react-toastify's built-in light / dark toast styles.
// MUI writes left / right into its styles; for a right-to-left language the
// plugin mirrors them. (Tailwind classes use start / end and need nothing.)
const ltrCache = createCache({ key: 'css' });
const rtlCache = createCache({ key: 'rtl', stylisPlugins: [prefixer, rtlPlugin] });

export function ThemeBridge({ children }: { children: ReactNode }) {
  const resolved = useResolvedUiTheme();
  const rtl = useAppStore((s) => isRtlLanguage(s.uiLanguage));

  useEffect(() => {
    applyResolvedUiTheme(resolved);
  }, [resolved]);

  const muiTheme = useMemo(
    () =>
      createTheme({
        direction: rtl ? 'rtl' : 'ltr',
        palette: { mode: resolved },
        // Normal case on every MUI button, tab and toggle (MUI's default is
        // capitals), to match the panel's own Tailwind buttons.
        typography: { button: { textTransform: 'none' } },
        components: {
          MuiButton: { styleOverrides: { root: { textTransform: 'none' } } },
          MuiTab: { styleOverrides: { root: { textTransform: 'none' } } },
          MuiToggleButton: { styleOverrides: { root: { textTransform: 'none' } } },
        },
      }),
    [resolved, rtl]
  );

  return (
    <CacheProvider value={rtl ? rtlCache : ltrCache}>
      <ThemeProvider theme={muiTheme}>
        {children}
        <ToastContainer theme={resolved} rtl={rtl} position={rtl ? 'top-left' : 'top-right'} />
      </ThemeProvider>
    </CacheProvider>
  );
}
