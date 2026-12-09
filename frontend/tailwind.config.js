/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        metro: {
          red: '#E31E24',
          yellow: '#FDB913',
          blue: '#0072BC',
          green: '#00A651',
          violet: '#802F8E',
          pink: '#EC4899',
          magenta: '#B81D7E',
          grey: '#808285',
          orange: '#F58220',
          golden: '#A47E28',
          cyan: '#00ADEF',
          aqua: '#00A99D',
          namobharat: '#F15A29',
          meerut: '#008FD5',
        }
      }
    },
  },
  plugins: [],
}
