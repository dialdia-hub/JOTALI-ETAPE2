/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        nuit: '#064E3B',
        cobalt: {
          DEFAULT: '#047857',
          dark: '#065F46',
        },
        ambre: '#D97706',
        anthracite: '#111827',
        bordure: '#DDE6E1',
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
