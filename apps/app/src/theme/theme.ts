import { createTheme } from '@mui/material/styles';

declare module '@mui/material/styles' {
  interface CssThemeVariables {
    enabled: true;
  }
}

/**
 * Minimal Material UI v9 light & dark theme (Inter + JetBrains Mono, calm teal accent, crisp outlines).
 * All components consume theme.vars.palette.* tokens exclusively; zero raw hex codes in UI files.
 */
export const appTheme = createTheme({
  cssVariables: {
    colorSchemeSelector: 'class',
  },
  defaultColorScheme: 'light',
  colorSchemes: {
    light: {
      palette: {
        mode: 'light',
        primary: {
          main: '#00695C',
          dark: '#004D40',
          light: '#00796B',
          contrastText: '#FFFFFF',
        },
        secondary: {
          main: '#37474F',
          contrastText: '#FFFFFF',
        },
        background: {
          default: '#F7F8FA',
          paper: '#FFFFFF',
        },
        text: {
          primary: '#12151C',
          secondary: '#525C6A',
        },
        divider: '#E2E6EC',
      },
    },
    dark: {
      palette: {
        mode: 'dark',
        primary: {
          main: '#4DB6AC',
          dark: '#26A69A',
          light: '#80CBC4',
          contrastText: '#081412',
        },
        secondary: {
          main: '#90A4AE',
          contrastText: '#0F1115',
        },
        background: {
          default: '#0F1115',
          paper: '#171A21',
        },
        text: {
          primary: '#F3F5F8',
          secondary: '#A3ADBD',
        },
        divider: '#282E3A',
        error: {
          main: '#F28B82',
          light: '#FAD2CF',
          dark: '#E57373',
          contrastText: '#12151C',
        },
        warning: {
          main: '#FFCC80',
          contrastText: '#12151C',
        },
        info: {
          main: '#81D4FA',
          contrastText: '#12151C',
        },
        success: {
          main: '#81C784',
          contrastText: '#12151C',
        },
      },
    },
  },
  shape: {
    borderRadius: 10,
  },
  typography: {
    fontFamily: `'Inter Variable', 'Inter', -apple-system, BlinkMacSystemFont, sans-serif`,
    h1: { fontSize: '1.625rem', fontWeight: 700, letterSpacing: '-0.02em' },
    h2: { fontSize: '1.25rem', fontWeight: 600, letterSpacing: '-0.015em' },
    h3: { fontSize: '1rem', fontWeight: 600 },
    body1: { fontSize: '0.9375rem', lineHeight: 1.6 },
    body2: { fontSize: '0.84375rem', lineHeight: 1.55 },
  },
  components: {
    MuiPaper: {
      defaultProps: { elevation: 0 },
      styleOverrides: {
        root: ({ theme }) => ({
          backgroundImage: 'none',
          border: `1px solid ${theme.vars.palette.divider}`,
        }),
      },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 600,
          borderRadius: 8,
          minHeight: 40,
        },
      },
    },
    MuiIconButton: {
      styleOverrides: {
        root: {
          borderRadius: 8,
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          fontWeight: 500,
        },
      },
    },
    MuiDrawer: {
      styleOverrides: {
        paper: {
          borderRadius: 0,
          borderTop: 'none',
          borderBottom: 'none',
          borderLeft: 'none',
        },
      },
    },
  },
});
