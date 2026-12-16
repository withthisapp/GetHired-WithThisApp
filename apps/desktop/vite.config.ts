/**
 * @author GetHired Contributers
 * @package Desktop
 * @namespace Root
 * @description Vite Config
 */

import { Resvg } from "@resvg/resvg-js";
import { readFileSync } from "node:fs";
import { defineConfig } from "vite";

export default defineConfig({
    plugins: [{
        name: "desktop-icon",
        generateBundle() {
            const wordmark = readFileSync(new URL(import.meta.resolve("@get-hired/ui-brand/wordmark.svg")), "utf8");
            const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 640 640">
                <rect x="64" y="64" width="512" height="512" rx="116" fill="#142e30"/>
                <g transform="translate(138.5 160.5)">${wordmark}</g>
            </svg>`;
            const source = new Resvg(svg, { font: { loadSystemFonts: false } }).render().asPng();
            this.emitFile({ type: "asset", fileName: "icon.png", source });
        },
    }],
    build: {
        rolldownOptions: {
            onwarn(warning, warn) {
                if (warning.code === "MODULE_LEVEL_DIRECTIVE" && warning.message.includes("use client")) return;
                warn(warning);
            },
        },
    },
});
