import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Generated shadcn/ui files are not hand-edited, so only the rules they fail are turned off,
  // and only for them. See context/feature-specs/phase-0/0.2-shadcn-setup-app-shell.md.
  {
    files: ["components/ui/**", "hooks/use-mobile.ts"],
    rules: {
      "react-hooks/set-state-in-effect": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generated Prisma Client. See context/feature-specs/phase-0/0.3-supabase-projects-prisma-setup.md.
    "lib/db/generated/**",
    // Playwright output. See context/feature-specs/phase-0/0.5-vitest-playwright-ci.md.
    "playwright-report/**",
    "test-results/**",
    "blob-report/**",
    "playwright/.cache/**",
  ]),
]);

export default eslintConfig;
