import type { Config } from 'tailwindcss';

const config = {
  darkMode: 'class',
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './src/**/*.{ts,tsx}',
  ],
  prefix: '',
  theme: {
    extend: {
      colors: {
        muted: 'hsl(var(--muted))',
        'muted-foreground': 'hsl(var(--muted-foreground))',
        accent: 'hsl(var(--accent))',
        'accent-foreground': 'hsl(var(--accent-foreground))',
        border: 'hsl(var(--border))',
        helpmeblue: {
          light: 'rgb(var(--helpmeblue-light) / <alpha-value>)',
          DEFAULT: 'rgb(var(--helpmeblue) / <alpha-value>)',
        },
        fb: {
          // ai-essay-FeedBack
          'teal-light': '#e4f3f3',
          'teal-mid': '#a8d8d8',
        },
      },
    },
  },
  important: '#html',
} satisfies Config;

export default config;
