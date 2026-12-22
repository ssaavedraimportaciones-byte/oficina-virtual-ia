import nextVitals from 'eslint-config-next/core-web-vitals'

const config = [
  ...nextVitals,
  // Reglas nuevas del compilador de React: son sugerencias de rendimiento, no errores.
  {
    rules: {
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/purity': 'warn',
      'react-hooks/refs': 'warn',
      'react-hooks/immutability': 'warn',
      'react-hooks/static-components': 'warn',
      'react-hooks/preserve-manual-memoization': 'warn',
    },
  },
  { ignores: ['.next/**', 'node_modules/**', 'lib/generated/**', 'next-env.d.ts'] },
]

export default config
