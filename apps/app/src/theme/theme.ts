import { createTheme } from '@mui/material/styles';

declare module '@mui/material/styles' {
  interface CssThemeVariables {
    enabled: true;
  }
}

export const DISPLAY_FONT = `'Literata Variable', 'Literata', Georgia, serif`;
export const BODY_FONT = `'Hanken Grotesk Variable', 'Hanken Grotesk', system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
export const MONO_FONT = `'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, SFMono-Regular, monospace`;

/**
 * Botanical Field Folio theme (light chalk sheet + deep pine workspace rail, pine-charcoal dark).
 * Zero raw hex tokens live in feature components; surfaces reference theme.vars or --rs-* tokens.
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
          main: '#14362B',
          dark: '#0E271E',
          light: '#1E4D3E',
          contrastText: '#FFFFFF',
        },
        secondary: {
          main: '#3F554B',
          contrastText: '#FFFFFF',
        },
        background: {
          default: '#F5F5F0',
          paper: '#FFFFFF',
        },
        text: {
          primary: '#14221B',
          secondary: '#4F5D55',
        },
        divider: '#DFDFD6',
        warning: {
          main: '#B45309',
          light: '#D97706',
          dark: '#92400E',
          contrastText: '#FFFFFF',
        },
        error: {
          main: '#B91C1C',
          light: '#EF4444',
          dark: '#991B1B',
          contrastText: '#FFFFFF',
        },
        success: {
          main: '#15803D',
          contrastText: '#FFFFFF',
        },
        info: {
          main: '#1D4ED8',
          contrastText: '#FFFFFF',
        },
      },
    },
    dark: {
      palette: {
        mode: 'dark',
        primary: {
          main: '#6EE7B7',
          dark: '#34D399',
          light: '#A7F3D0',
          contrastText: '#081812',
        },
        secondary: {
          main: '#9AB0A3',
          contrastText: '#0E1411',
        },
        background: {
          default: '#111413',
          paper: '#181C1A',
        },
        text: {
          primary: '#F2F4F0',
          secondary: '#B0BDB5',
        },
        divider: '#2A332E',
        warning: {
          main: '#FBBF24',
          light: '#FCD34D',
          dark: '#F59E0B',
          contrastText: '#141106',
        },
        error: {
          main: '#F28B82',
          light: '#FAD2CF',
          dark: '#E57373',
          contrastText: '#12151C',
        },
        success: {
          main: '#6EE7B7',
          contrastText: '#081812',
        },
        info: {
          main: '#7DD3FC',
          contrastText: '#0C1720',
        },
      },
    },
  },
  shape: {
    borderRadius: 8,
  },
  typography: {
    fontFamily: BODY_FONT,
    h1: {
      fontFamily: DISPLAY_FONT,
      fontSize: '1.875rem',
      fontWeight: 600,
      lineHeight: 1.18,
      letterSpacing: '-0.02em',
    },
    h2: {
      fontFamily: DISPLAY_FONT,
      fontSize: '1.25rem',
      fontWeight: 600,
      lineHeight: 1.28,
      letterSpacing: '-0.015em',
    },
    h3: {
      fontFamily: BODY_FONT,
      fontSize: '0.9875rem',
      fontWeight: 600,
      lineHeight: 1.35,
    },
    body1: {
      fontSize: '0.9375rem',
      lineHeight: 1.62,
    },
    body2: {
      fontSize: '0.84375rem',
      lineHeight: 1.55,
    },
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
    MuiToggleButton: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 600,
          minHeight: 38,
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
          borderRadius: 6,
          transition: 'border-color 120ms ease-out, box-shadow 120ms ease-out',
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
