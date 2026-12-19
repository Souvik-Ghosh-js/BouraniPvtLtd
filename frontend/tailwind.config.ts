import type { Config } from 'tailwindcss';

export default {
  content: ['./src/**/*.{ts,tsx}'],
  safelist: ['text-left', 'text-right', 'text-center'],
  theme: {
    extend: {
      colors: {
        // Warm neutrals (replaces the default cool slate everywhere) — pairs with the maroon brand
        slate: {
          50: '#f8f7f5', 100: '#f2f0ed', 200: '#e7e4e0', 300: '#d6d2cc', 400: '#a9a39c',
          500: '#79726b', 600: '#58524c', 700: '#3e3934', 800: '#28241f', 900: '#191613', 950: '#0d0b09',
        },
        brand: {
          50: '#fdf3f6', 100: '#fae6ec', 200: '#f4c8d5', 300: '#ea9bb1', 400: '#dc6587',
          500: '#c93f66', 600: '#a92a51', 700: '#861d42', 800: '#6f1a38', 900: '#5c1830', 950: '#36091a',
        },
        gold: {
          50: '#fdf9ec', 100: '#faf0c9', 200: '#f4df8f', 300: '#eec955', 400: '#e8b52e',
          500: '#d4961a', 600: '#b97313', 700: '#945313', 800: '#7a4217', 900: '#673717',
        },
      },
      fontFamily: {
        sans: ['var(--font-geist-sans)', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        display: ['var(--font-geist-sans)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-geist-mono)', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        card: '0 1px 2px 0 rgb(40 20 25 / 0.03)',
        lift: '0 8px 24px rgb(40 20 25 / 0.08)',
        pop: '0 12px 40px rgb(40 20 25 / 0.14), 0 2px 8px rgb(40 20 25 / 0.06)',
        brand: '0 2px 8px rgb(134 29 66 / 0.22)',
      },
      keyframes: {
        shimmer: { from: { backgroundPosition: '-400% 0' }, to: { backgroundPosition: '400% 0' } },
        fadeIn: { from: { opacity: '0', transform: 'translateY(6px)' }, to: { opacity: '1', transform: 'none' } },
        scaleIn: { from: { opacity: '0', transform: 'scale(0.96)' }, to: { opacity: '1', transform: 'scale(1)' } },
        slideUp: { from: { opacity: '0', transform: 'translateY(24px)' }, to: { opacity: '1', transform: 'none' } },
        progress: { '0%': { transform: 'translateX(-100%)' }, '100%': { transform: 'translateX(250%)' } },
      },
      animation: {
        shimmer: 'shimmer 1.6s ease-in-out infinite',
        fade: 'fadeIn 0.3s cubic-bezier(0.23,1,0.32,1) both',
        scale: 'scaleIn 0.22s cubic-bezier(0.23,1,0.32,1) both',
        'slide-up': 'slideUp 0.28s cubic-bezier(0.23,1,0.32,1) both',
        progress: 'progress 1.1s ease-in-out infinite',
      },
      transitionTimingFunction: { out: 'cubic-bezier(0.23,1,0.32,1)' },
    },
  },
  plugins: [],
} satisfies Config;
