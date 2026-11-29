/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: 'rgb(var(--bg) / <alpha-value>)', card: 'rgb(var(--card) / <alpha-value>)', tx: 'rgb(var(--tx) / <alpha-value>)',
        mu: 'rgb(var(--mu) / <alpha-value>)', bd: 'rgb(var(--bd) / <alpha-value>)', ac: 'rgb(var(--ac) / <alpha-value>)',
        ad: 'rgb(var(--ad) / <alpha-value>)', rl: 'rgb(var(--rl) / <alpha-value>)', ok: 'rgb(var(--ok) / <alpha-value>)', wa: 'rgb(var(--wa) / <alpha-value>)'
      },
      fontFamily: { sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'] },
      boxShadow: { card: '0 1px 3px rgba(36,33,36,.07)', lift: '0 6px 18px rgba(143,16,40,.10)' }
    }
  },
  plugins: []
};
