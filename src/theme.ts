import { createTheme, Theme } from '@mui/material/styles'

export const make_theme = (dark: boolean): Theme => createTheme({
  palette: {
    mode: dark ? 'dark' : 'light',
    primary: { main: '#de632e' },
    secondary: { main: '#ffd600' },
  },
})
