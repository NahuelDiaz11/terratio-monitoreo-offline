import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        terratio: {
          50: '#eef5f1',
          100: '#d5e7dd',
          600: '#275946',
          700: '#1f4939',
          800: '#18392d',
          900: '#142e25',
        },
      },
    },
  },
  plugins: [],
};

export default config;
