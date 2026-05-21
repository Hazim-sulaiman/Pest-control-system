import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        /* ── Brand / Primary ─────────────────────────────── */
        brand: {
          50:  '#f0f9ff',
          100: '#e0f2fe',
          200: '#bae6fd',
          500: '#0ea5e9',
          600: '#0284c7',
          700: '#0369a1',
          900: '#0c4a6e',
        },

        /* ── Sidebar semantic colours ────────────────────── */
        sidebar: {
          DEFAULT: '#0f172a',   /* main background  */
          hover:   '#1e293b',   /* item hover state */
          active:  '#0284c7',   /* active item      */
          text:    '#94a3b8',   /* label text       */
          border:  '#1e293b',   /* dividers         */
        },

        /* ── App surface colours ─────────────────────────── */
        surface: {
          DEFAULT: '#ffffff',   /* card background  */
          app:     '#f1f5f9',   /* page background  */
          subtle:  '#f8fafc',   /* table header bg  */
        },
      },

      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },

      /* ── Extra shadow ramp ───────────────────────────────── */
      boxShadow: {
        phc:    '0 1px 3px 0 rgb(0 0 0 / 0.08), 0 1px 2px -1px rgb(0 0 0 / 0.05)',
        'phc-md': '0 4px 6px -1px rgb(0 0 0 / 0.07), 0 2px 4px -2px rgb(0 0 0 / 0.04)',
        'phc-lg': '0 10px 15px -3px rgb(0 0 0 / 0.08), 0 4px 6px -4px rgb(0 0 0 / 0.04)',
      },

      /* ── Transition durations from tokens ────────────────── */
      transitionDuration: {
        '120': '120ms',
        '180': '180ms',
        '260': '260ms',
      },
    },
  },
  plugins: [],
} satisfies Config
