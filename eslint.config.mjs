/**
 * ESLint flat config: Next.js core-web-vitals and TypeScript presets, with the default
 * eslint-config-next ignores (.next, out, build, next-env.d.ts) restated via globalIgnores.
 */
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
