import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Keep demo data out of production code paths: only the mock client may
  // import mock data, and UI code must go through "@/lib/api".
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/lib/api/**", "src/lib/mock-data/**", "src/server/**", "src/app/api/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/lib/mock-data", "@/lib/mock-data/*", "**/mock-data", "**/mock-data/*"],
              message: "Mock data may only be used by src/lib/api/mock-client.ts.",
            },
            {
              group: ["@/lib/api/*", "!@/lib/api/index"],
              message: 'Import from "@/lib/api" instead of individual client files.',
            },
            {
              group: ["@/server", "@/server/*", "**/server/*"],
              message: "Server-only code (tokens, backend access) must never be imported by browser code.",
            },
          ],
        },
      ],
    },
  },
  // The server layer (route handlers + src/server) talks to Person A’s backend.
  // It must not use demo data or the browser API client.
  {
    files: ["src/server/**/*.ts", "src/app/api/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/lib/mock-data", "@/lib/mock-data/*", "**/mock-data", "**/mock-data/*", "@/lib/api", "@/lib/api/*"],
              message: "The server layer must not use demo data or the browser API client.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/lib/api/http-client.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/lib/mock-data", "@/lib/mock-data/*", "**/mock-data", "**/mock-data/*", "./mock-client"],
              message: "The live HTTP client must not depend on mock code.",
            },
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Sample repository for scoring the backend scanner; not app code.
    "tests/fixtures/scanner-repo/**",
    // Person A’s backend has its own toolchain and tests (node --test).
    "person-a-backend/**",
  ]),
]);

export default eslintConfig;
