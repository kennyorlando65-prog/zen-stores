/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#141414',
        ink2: '#3D3A36',
        muted: '#7A736B',
        line: '#E6E1D9',
        cream: '#FAF8F4',
        sand: '#F2EEE7',
        accent: '#F26B21',
        'accent-dark': '#D4550F',
        'accent-soft': '#FDF0E7',
        ok: '#1F7A4D',
        warn: '#B45309',
        bad: '#B42318',
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      borderRadius: { xl2: '1.25rem' },
      boxShadow: {
        card: '0 1px 2px rgba(20,20,20,0.04), 0 8px 24px -12px rgba(20,20,20,0.10)',
        lift: '0 2px 4px rgba(20,20,20,0.05), 0 18px 40px -18px rgba(20,20,20,0.18)',
      },
      maxWidth: { shell: '1180px' },
    },
  },
  plugins: [],
};
