/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Scripts
 * @description Package
 */

import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { prepareTex } from "./tex.ts";
import { build, type Configuration } from "electron-builder";
import { readVersion } from "@get-hired/release/version";

const { version, build: buildNumber } = readVersion("version.json");
const { productName } = JSON.parse(await readFile("package.json", "utf8"));
const { version: electronVersion } = createRequire(import.meta.url)("electron/package.json");
const release = process.env.GET_HIRED_RELEASE === "true";
const repository = process.env.GET_HIRED_RELEASE_REPOSITORY || "withthisapp/GetHired-WithThisApp";
if (!/^[\w-]+\/[\w.-]+$/.test(repository)) {
    throw new Error("Expected an owner/repository release destination.");
}
const [owner, repo] = repository.split("/");
if (!owner || !repo) {
    throw new Error("Missing release destination");
}
if (!release) {
    process.env.CSC_IDENTITY_AUTO_DISCOVERY = "false";
    delete process.env.CSC_LINK;
    delete process.env.WIN_CSC_LINK;
}
const beta = version.includes("-beta.");
if (release && (process.env.RELEASE_VERSION !== version || process.env.RELEASE_BUILD !== String(buildNumber))) {
    throw new Error("Release inputs must match version.json");
}

if (release) {
    let required: string[];
    if (process.platform === "darwin") {
        required = ["CSC_LINK", "APPLE_ID", "APPLE_APP_SPECIFIC_PASSWORD", "APPLE_TEAM_ID"];
    } else if (process.platform === "win32") {
        required = ["WIN_CSC_LINK"];
    } else {
        required = [];
    }
    for (const key of required) {
        if (!process.env[key]) {
            throw new Error("Missing release credential " + key);
        }
    }
}

// Stage only the three build products. Neither the workspace dependency graph
// nor a running development server belongs in the packaged application.
const stage = "dist/app";
await rm(stage, { recursive: true, force: true });
await mkdir(stage);
for (const path of ["main.cjs", "preload.cjs", "ui"]) {
    await cp("dist/" + path, stage + "/" + path, { recursive: true });
}
await writeFile(
    stage + "/package.json",
    JSON.stringify({
        name: "get-hired",
        productName,
        version,
        main: "main.cjs",
        author: "With This App",
        description: "A desktop browser for job applications",
    }),
);
if (release) {
    await writeFile(stage + "/updates-enabled", version);
}

const config: Configuration = {
    appId: "app.withthis.gethired",
    productName,
    electronVersion,
    buildNumber: String(buildNumber),
    directories: { app: stage, output: "dist/release" },
    artifactName: "Get-Hired-${version}-${os}-${arch}.${ext}",
    icon: "dist/ui/icon.png",
    asar: true,
    extraResources: [
        { from: "dist/tex/bundle", to: "tex/bundle" },
        { from: "dist/tex/${arch}", to: "tex/bin" },
    ],
    // esbuild already bundled all runtime dependencies. Skip workspace traversal too.
    beforeBuild: async () => false,
    forceCodeSigning: release && process.platform !== "linux",
    publish: { provider: "github", owner, repo, channel: beta ? "beta" : "latest" },
    mac: {
        bundleVersion: String(buildNumber),
        category: "public.app-category.productivity",
        target: ["dmg", "zip"],
        hardenedRuntime: release,
        notarize: release,
        ...(!release && { identity: "-" }),
    },
    win: { target: "nsis", verifyUpdateCodeSignature: true },
    nsis: { oneClick: false, perMachine: false, deleteAppDataOnUninstall: false },
    linux: { target: "AppImage", category: "Office", executableName: "get-hired" },
};

const both = process.platform === "darwin" && process.env.GET_HIRED_MAC_ARCHS === "both";
await prepareTex(both ? ["arm64", "x64"] : undefined);
await build({
    config,
    publish: "never",
    dir: process.argv.includes("--dir"),
    ...(both ? { arm64: true, x64: true } : {}),
});
