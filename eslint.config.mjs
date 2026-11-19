import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["components/**/*.{ts,tsx}", "app/demo/**/*.{ts,tsx}", "lib/demo-data.ts"],
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [{
          group: ["@/lib/server/**", "**/lib/server/**", "@prisma/client", "@prisma/adapter-pg", "pg", "better-auth", "better-auth/*"],
          message: "The demo and UI must remain independent of server/database/auth modules.",
        }],
      }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "lib/server/generated/**",
  ]),
]);

export default eslintConfig;
