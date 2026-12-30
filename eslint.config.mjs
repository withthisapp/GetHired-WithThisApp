/**
 * @author GetHired Contributors
 * @package Root
 * @namespace Root
 * @description Eslint Config
 */

import astro from "eslint-plugin-astro";
import ts from "typescript-eslint";

export default [
    {
        ignores: [
            "**/node_modules/**",
            "**/dist/**",
            "**/coverage/**",
            "**/.turbo/**",
            "**/.astro/**",
            "**/.wrangler/**",
            "**/.cloudflare/**",
            "**/build/**",
            "**/build-dev/**",
            "artifacts/**",
            "working/**",
            "specs/**",
            "test-results/**",
        ],
    },
    ...astro.configs.recommended,
    {
        files: ["**/*.astro", "**/*.astro/**"],
        plugins: { "@typescript-eslint": ts.plugin },
        rules: {
            curly: ["error", "all"],
            eqeqeq: ["error", "always"],
            "no-var": "error",
            "object-shorthand": "error",
            "prefer-const": "error",
            "@typescript-eslint/consistent-type-imports": [
                "error",
                { prefer: "type-imports", fixStyle: "separate-type-imports", disallowTypeAnnotations: false },
            ],
            "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
        },
    },
];
