import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif']
      },
      colors: {
        ink: '#1f2933',
        line: '#d8dee4',
        basil: '#2f6f4e',
        saffron: '#b7791f',
        tomato: '#b23b3b'
      }
    }
  },
  plugins: []
} satisfies Config;

