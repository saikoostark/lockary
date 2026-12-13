import { createTheme } from '@mui/material/styles'
import type { Mode } from './types'

const FONT =
  "'Inter', 'Segoe UI', system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif"
const MONO = "'JetBrains Mono', 'SFMono-Regular', Consolas, monospace"

export function buildTheme(mode: Mode) {
  const dark = mode === 'dark'

  return createTheme({
    palette: {
      mode,
      primary: {
        main: dark ? '#7fe3b0' : '#0f7a56',
        dark: dark ? '#5dc794' : '#0a5c41',
        contrastText: dark ? '#07140c' : '#ffffff',
      },
      secondary: {
        main: dark ? '#e8c48f' : '#a8623a',
        contrastText: dark ? '#1a1206' : '#ffffff',
      },
      background: {
        default: dark ? '#0a0a0b' : '#f3f0eb',
        paper: dark ? '#151517' : '#ffffff',
      },
      divider: dark ? 'rgba(255,255,255,0.09)' : 'rgba(28,24,18,0.10)',
      text: {
        primary: dark ? '#f2efea' : '#1b1917',
        secondary: dark ? '#a5a19b' : '#6d675f',
      },
      success: { main: dark ? '#7fe3b0' : '#0f7a56' },
      warning: { main: dark ? '#e8c48f' : '#9a5f1c' },
      error: { main: dark ? '#ff9a85' : '#b3261e' },
      info: { main: dark ? '#9cc6ff' : '#2b5d94' },
    },
    shape: { borderRadius: 10 },
    typography: {
      fontFamily: FONT,
      h4: { fontWeight: 700, letterSpacing: '-0.035em' },
      h5: { fontWeight: 700, letterSpacing: '-0.03em' },
      h6: { fontWeight: 700, letterSpacing: '-0.02em' },
      subtitle2: { fontWeight: 600, letterSpacing: '0.01em' },
      button: { textTransform: 'none', fontWeight: 650, letterSpacing: '0.01em' },
      overline: { letterSpacing: '0.14em', fontWeight: 700 },
    },
    components: {
      MuiPaper: {
        styleOverrides: {
          root: { backgroundImage: 'none' },
        },
      },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: { borderRadius: 8, paddingInline: 18, minHeight: 38 },
          sizeSmall: { paddingInline: 14 },
        },
      },
      MuiIconButton: {
        styleOverrides: { root: { borderRadius: 8 } },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            borderRadius: 8,
            backgroundColor: dark ? 'rgba(255,255,255,0.03)' : 'rgba(28,24,18,0.02)',
          },
          notchedOutline: {
            borderColor: dark ? 'rgba(255,255,255,0.12)' : 'rgba(28,24,18,0.14)',
          },
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: {
            borderRadius: 14,
            border: `1px solid ${dark ? 'rgba(255,255,255,0.08)' : 'rgba(28,24,18,0.08)'}`,
            backgroundImage: dark
              ? 'linear-gradient(180deg, #19191c 0%, #141416 100%)'
              : 'linear-gradient(180deg, #ffffff 0%, #fbfaf8 100%)',
          },
        },
      },
      MuiDialogTitle: {
        styleOverrides: { root: { fontWeight: 700, letterSpacing: '-0.02em' } },
      },
      MuiChip: {
        styleOverrides: {
          root: { borderRadius: 6, fontWeight: 600 },
          outlined: { borderColor: dark ? 'rgba(255,255,255,0.16)' : 'rgba(28,24,18,0.16)' },
        },
      },
      MuiTableCell: {
        styleOverrides: {
          head: {
            fontWeight: 700,
            whiteSpace: 'nowrap',
            textTransform: 'uppercase',
            letterSpacing: '0.08em',
            fontSize: 11,
            color: dark ? '#a5a19b' : '#6d675f',
            backgroundColor: dark ? '#151517' : '#faf8f5',
          },
        },
      },
      MuiTooltip: {
        styleOverrides: {
          tooltip: { borderRadius: 6, fontSize: 12, padding: '6px 10px' },
        },
      },
      MuiToggleButton: {
        styleOverrides: {
          root: {
            borderRadius: 6,
            textTransform: 'none',
            fontWeight: 650,
            border: '1px solid transparent',
          },
        },
      },
      MuiToggleButtonGroup: {
        styleOverrides: {
          root: { borderRadius: 6, gap: 4 },
          grouped: { '&:not(:first-of-type)': { borderLeft: 0 } },
        },
      },
      MuiAlert: {
        styleOverrides: {
          root: { borderRadius: 8 },
        },
      },
      MuiTablePagination: {
        styleOverrides: {
          root: { borderTop: '1px solid', borderColor: dark ? 'rgba(255,255,255,0.08)' : 'rgba(28,24,18,0.08)' },
        },
      },
      MuiListItemButton: {
        styleOverrides: { root: { borderRadius: 8 } },
      },
    },
  })
}

export const MONO_FONT = MONO
