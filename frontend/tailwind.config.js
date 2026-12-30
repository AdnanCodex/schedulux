/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: ['selector', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        sx: {
          bg: 'var(--bg)', card: 'var(--card)', side: 'var(--side)',
          tx: 'var(--tx)', mu: 'var(--mu)', bd: 'var(--bd)', ac: 'var(--ac)',
        },
      },
    },
  },
  plugins: [],
};
