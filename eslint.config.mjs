/**
 * @author GetHired Contributors
 * @package Root
 * @namespace Root
 * @description Eslint Config
 */

import hooks from "eslint-plugin-react-hooks";
import ts from "typescript-eslint";

export default [
    { ignores: ["**/dist/**", "**/coverage/**", "**/*.d.ts", "**/node_modules/**"] },
    {
        files: ["**/*.{ts,tsx,js,cjs,mjs}"],
        languageOptions: { parser: ts.parser },
        plugins: { "@typescript-eslint": ts.plugin, "react-hooks": hooks },
        rules: {
            curly: ["error", "all"],
            eqeqeq: ["error", "always"],
            "no-var": "error",
            "no-debugger": "error",
            "no-unreachable": "error",
            "no-dupe-else-if": "error",
            "no-duplicate-case": "error",
            "no-fallthrough": "error",
            "no-unsafe-finally": "error",
            "@typescript-eslint/no-unused-expressions": "error",
            "no-constant-condition": ["error", { checkLoops: "allExceptWhileTrue" }],
            "no-nested-ternary": "error",
            "@typescript-eslint/no-shadow": "error",
            "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", ignoreRestSiblings: true }],
            "react-hooks/rules-of-hooks": "error",
            "react-hooks/exhaustive-deps": "error",
        },
    },
    {
        files: ["**/*.{ts,tsx}"],
        ignores: ["**/test/**", "**/*.test.ts"],
        languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
        rules: {
            "@typescript-eslint/await-thenable": "error",
            "@typescript-eslint/no-base-to-string": "error",
            "@typescript-eslint/no-confusing-void-expression": ["error", { ignoreVoidOperator: true }],
            "@typescript-eslint/no-deprecated": "error",
            "@typescript-eslint/no-floating-promises": "error",
            "@typescript-eslint/no-misused-promises": "error",
            "@typescript-eslint/no-unnecessary-condition": [
                "error",
                { allowConstantLoopConditions: "only-allowed-literals" },
            ],
            "@typescript-eslint/no-unsafe-enum-comparison": "error",
            "@typescript-eslint/only-throw-error": "error",
            "@typescript-eslint/switch-exhaustiveness-check": "error",
        },
    },
];
