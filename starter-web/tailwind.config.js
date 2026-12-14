/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,js,ts}'],
  theme: {
    extend: {
      colors: {
        primary: { DEFAULT: '#184AEF', dark: '#0a2dbf', light: '#4a70f5' },
        secondary: { DEFAULT: '#27F3E0' },
        neutral: {
          0: '#ffffff',
          50: '#F5F0F3',
          100: '#ECE2E8',
          200: '#E3D4DD',
          300: '#BDB1B8',
          400: '#8F8F8F',
          500: '#666666',
          600: '#4D4D4D',
          700: '#333333',
          800: '#1A1A1A',
          900: '#000000'
        },
        ink: '#0B1533',
        page: '#F6F7FB',
        line: { DEFAULT: '#E3E6EF', strong: '#D5DAE6' },
        'tile-line': '#E8EBF3',
        divider: '#EEF0F5',
        muted: '#5A6378',
        body2: '#4A5470',
        tag: '#33405F',
        tint: '#EAF0FF',
        accent: '#27F3E0',
        chip: '#F0F2F8',
        code: '#F3F5FB',
        tile: { DEFAULT: '#F4F6FA', dark: '#1E2433' },
        track: '#E9ECF4',
        'kind-example-bg': '#EAF0FF',
        'kind-example-fg': '#0A2DBF',
        'kind-connector-bg': '#DDF5E8',
        'kind-connector-fg': '#0B4F2E',
        'kind-plugin-bg': '#FCEFC2',
        'kind-plugin-fg': '#4A3A00',
        'kind-client-sdk-bg': '#F1E8FF',
        'kind-client-sdk-fg': '#4B1E8C'
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'monospace']
      },
      borderRadius: { s: '0.5em', DEFAULT: '0.5rem' },
      maxWidth: { content: '80rem' }
    }
  },
  plugins: []
}
