const teal = {
  50: '#f0fdfa', 100: '#ccfbf1', 200: '#99f6e4', 300: '#5eead4', 400: '#14b8a6',
  500: '#0d9488', 600: '#0f766e', 700: '#115e59', 800: '#134e4a', 900: '#042f2e', 950: '#022c22'
};
// Parceiro tonal dos gradientes (era purple/violet): mais um passo abaixo do teal,
// para que "from-indigo-600 to-purple-700" continue lendo como gradiente.
const tealDeep = {
  50: '#f0fdfa', 100: '#ccfbf1', 200: '#99f6e4', 300: '#5eead4', 400: '#0d9488',
  500: '#0f766e', 600: '#115e59', 700: '#134e4a', 800: '#042f2e', 900: '#022c22', 950: '#012620'
};
// Irmao frio nos gradientes (era blue) e cor categorica em Quiz/MindMap.
const cyan = {
  50: '#ecfeff', 100: '#cffafe', 200: '#a5f3fc', 300: '#67e8f9', 400: '#06b6d4',
  500: '#0891b2', 600: '#0e7490', 700: '#155e75', 800: '#164e63', 900: '#083344', 950: '#052b38'
};
// Sucesso (era emerald): mais amarelado que a primaria e escurecido pelo mesmo
// motivo de contraste — branco sobre green-600 puro dava 3.3:1.
const green = {
  50: '#f0fdf4', 100: '#dcfce7', 200: '#bbf7d0', 300: '#86efac', 400: '#22c55e',
  500: '#16a34a', 600: '#15803d', 700: '#166534', 800: '#14532d', 900: '#052e16', 950: '#031c0d'
};

module.exports = {
  content: ['./index.html', './client/src/**/*.{ts,tsx}'],
  // These classes were composed at runtime while the app used the Play CDN.
  safelist: [
    { pattern: /^(bg|text|ring|border)-(gray|slate|indigo|purple|blue|amber|orange|red|green|teal|emerald)-(100|200|300|500|600|700)$/, variants: ['hover'] },
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        primary: teal,
        indigo: teal,
        purple: tealDeep,
        violet: tealDeep,
        blue: cyan,
        emerald: green,
        paper: '#fdfbf7',
        ink: { DEFAULT: '#1c1917', soft: '#57534e', faint: '#a8a29e' }
      },
      fontFamily: {
        sans: ['Inter', 'sans-serif'],
        serif: ['Merriweather', 'serif']
      }
    }
  }
};
