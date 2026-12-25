/**
 * @author GetHired Contributors
 * @package Website
 * @namespace Root
 * @description Astro Config
 */

import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";

export default defineConfig({
    site: "https://get-hired.withthis.app",
    integrations: [react()],
    vite: { plugins: [tailwindcss()] },
});
