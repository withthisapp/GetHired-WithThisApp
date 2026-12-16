/**
 * @author GetHired Contributers
 * @package Desktop
 * @namespace Root
 * @description Vite Config
 */

import { defineConfig } from "vite";

export default defineConfig({
    build: {
        rolldownOptions: {
            onwarn(warning, warn) {
                if (warning.code === "MODULE_LEVEL_DIRECTIVE" && warning.message.includes("use client")) return;
                warn(warning);
            },
        },
    },
});
