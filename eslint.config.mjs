import { defineConfig, globalIgnores } from "eslint/config"
import nextVitals from "eslint-config-next/core-web-vitals"
import nextTs from "eslint-config-next/typescript"

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // `const { a: _a, ...resto } = x` y parámetros con «_» son a propósito
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", ignoreRestSiblings: true }],
      // Reglas del React Compiler (activo en next.config.mjs). Donde marcan un patrón (ref con la última función,
      // reiniciar un formulario al abrirlo, Date.now() en un temporizador), el compilador deja ese componente sin
      // optimizar y funciona como antes; quedan como avisos para irlos limpiando sin bloquear.
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/immutability": "warn",
      "react-hooks/purity": "warn",
      "react-hooks/preserve-manual-memoization": "warn",
    },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "graphify-out/**", ".claude/**"]),
])
