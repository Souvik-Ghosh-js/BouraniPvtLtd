import type { Config } from 'tailwindcss';

export default {
  content: ['./src/**/*.{ts,tsx}'],
  safelist: ['text-left', 'text-right', 'text-center'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#fdf2f5', 100: '#fbe6ec', 200: '#f6c9d6', 300: '#ee9db4', 400: '#e2678a',
          500: '#cf3f67', 600: '#b02a52', 700: '#8f1f43', 800: '#761c3a', 900: '#621a33', 950: '#3a0a1a',
        },
        gold: {
          50: '#fdf9ec', 100: '#faf0c9', 200: '#f4df8f', 300: '#eec955', 400: '#e8b52e',
          500: '#d4961a', 600: '#b97313', 700: '#945313', 800: '#7a4217', 900: '#673717',
        },
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
        display: ['var(--font-display)', 'Georgia', 'serif'],
      },
      boxShadow: {
        card: '0 1px 2px 0 rgb(16 24 40 / 0.04), 0 1px 3px 0 rgb(16 24 40 / 0.06)',
      },
    },
  },
  plugins: [],
} satisfies Config;
