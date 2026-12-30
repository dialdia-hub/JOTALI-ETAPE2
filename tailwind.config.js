/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        nuit: '#0F172A',
        cobalt: {
          DEFAULT: '#2563EB',
          dark: '#1D4ED8',
        },
        ambre: '#D97706',
        anthracite: '#1E293B',
        bordure: '#E2E8F0',
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
