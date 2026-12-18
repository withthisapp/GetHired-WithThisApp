/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Scripts
 * @description Build
 */

import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createRequire } from "node:module";
import { build, context, type BuildOptions } from "esbuild";
import { build as bundleUI, createServer } from "vite";

import { prepareTex } from "./tex.ts";

await prepareTex();
const entries = { main: "src/main/index.ts", preload: "src/preload/index.ts" };
const options: BuildOptions = {
    platform: "node",
    bundle: true,
    external: ["electron"],
    outExtension: { ".js": ".cjs" },
    outdir: "dist",
    define: { "process.env.GET_HIRED_DEV_URL": "undefined" },
};

async function develop() {
    const nonce = randomBytes(18).toString("base64");
    const server = await createServer({
        server: { host: "127.0.0.1", cors: false },
        html: { cspNonce: nonce },
        plugins: [
            {
                name: "desktop-development-csp",
                transformIndexHtml(html) {
                    return html
                        .replace("script-src 'self'", "script-src 'self' 'nonce-" + nonce + "'")
                        .replace("style-src 'self'", "style-src 'self' 'nonce-" + nonce + "'")
                        .replace("default-src 'self'", "default-src 'self'; connect-src 'self' ws://127.0.0.1:*");
                },
            },
        ],
    });
    await server.listen();
    const url = server.resolvedUrls!.local[0];
    server.printUrls();
    const electron: string = createRequire(import.meta.url)("electron");
    let child: ChildProcess | undefined;
    let stopping = false;
    const isStopping = () => stopping;
    const ready = new Set<string>();
    let queue = Promise.resolve();
    const watchers = await Promise.all(
        Object.entries(entries).map(([name, entry]) =>
            context({
                ...options,
                entryPoints: { [name]: entry },
                outdir: "dist/dev",
                define: { "process.env.GET_HIRED_DEV_URL": JSON.stringify(url) },
                plugins: [
                    {
                        name: "reload-desktop",
                        setup(builder) {
                            builder.onEnd((result) => {
                                if (result.errors.length) {
                                    return;
                                }
                                const initial = ready.size < 2;
                                ready.add(name);
                                if (ready.size < 2) {
                                    return;
                                }
                                queue = queue.then(async () => {
                                    if (isStopping()) {
                                        return;
                                    }
                                    if (!initial && name === "preload") {
                                        server.ws.send({ type: "full-reload" });
                                        return;
                                    }
                                    if (child) {
                                        const previous = child;
                                        child = undefined;
                                        const exited = once(previous, "exit");
                                        previous.kill();
                                        await exited;
                                    }
                                    if (isStopping()) {
                                        return;
                                    }
                                    const next = (child = spawn(electron, ["dist/dev/main.cjs"], { stdio: "inherit" }));
                                    next.once("exit", (code) => {
                                        if (next === child) {
                                            void close(code ?? 0);
                                        }
                                    });
                                });
                            });
                        },
                    },
                ],
            }),
        ),
    );
    async function close(code: number) {
        if (isStopping()) {
            return;
        }
        stopping = true;
        process.exitCode = code;
        child?.kill();
        await Promise.all([server.close(), ...watchers.map((w) => w.dispose())]);
    }
    process.once("SIGINT", () => void close(0));
    process.once("SIGTERM", () => void close(0));
    await Promise.all(watchers.map((w) => w.watch()));
}

if (process.argv.includes("--dev")) {
    await develop();
} else {
    await bundleUI({ base: "./", build: { outDir: "dist/ui" } });
    await build({ ...options, entryPoints: entries });
}
