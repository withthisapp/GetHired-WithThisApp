/**
 * @author GetHired Contributors
 * @package Scripts
 * @namespace Scripts_Release
 * @description Github
 */

import { openAsBlob } from "node:fs";
import { compare, parseVersion, type Version } from "@get-hired/release/version";

export interface Asset {
    name: string;
    size: number;
    digest: string;
    path: string;
}
interface Uploaded {
    id: number;
    name: string;
    size: number;
    state: string;
    digest?: string;
}
interface Release {
    id: number;
    tag_name: string;
    body: string | null;
    draft: boolean;
    prerelease: boolean;
    target_commitish: string;
    assets: Uploaded[];
}

interface Options extends Version {
    source: string;
    destination: string;
    sha: string;
    notes: string;
    sourceToken: string;
    releaseToken: string;
}

function repository(name: string, token: string) {
    if (!/^[\w.-]+\/[\w.-]+$/.test(name) || !token) {
        throw new Error("Missing release repository or token");
    }
    return async function request(path: string, method = "GET", body?: object, optional = false) {
        const upload = body instanceof Blob;
        const url = "https://" + (upload ? "uploads" : "api") + ".github.com/repos/" + name + path;
        const response = await fetch(url, {
            method,
            redirect: "error",
            headers: {
                Authorization: "Bearer " + token,
                Accept: "application/vnd.github+json",
                "Content-Type": upload ? "application/octet-stream" : "application/json",
            },
            body: upload ? body : JSON.stringify(body),
        });
        if (optional && response.status === 404) {
            return;
        }
        if (!response.ok) {
            throw new Error(method + " " + path + " failed (" + response.status + ")");
        }
        if (response.status !== 204) {
            return response.json();
        }
    };
}

async function findRelease(request: ReturnType<typeof repository>, tag: string): Promise<Release | undefined> {
    // The tag endpoint omits drafts. Search all pages so retries can reuse them.
    for (let page = 1; ; page++) {
        const list: Release[] = await request("/releases?per_page=100&page=" + page);
        const found = list.find((r) => r.tag_name === tag);
        if (found || list.length < 100) {
            return found;
        }
    }
}

export function canPromote(candidate: Version, main: Version, latest?: string) {
    if (candidate.version.includes("-") || main.version !== candidate.version || main.build !== candidate.build) {
        return false;
    }
    return !latest || compare(candidate.version, latest.replace(/^v/, "")) > 0;
}

function matches(remote: Uploaded, local: Asset) {
    return remote.state === "uploaded" && remote.size === local.size && remote.digest === local.digest;
}

export async function publish(options: Options, assets: Asset[]) {
    const { source, destination, version, build, sha, notes } = options;
    if (!/^[a-f0-9]{40}$/.test(sha) || !assets.length) {
        throw new Error("Missing source commit or release assets");
    }
    const read = repository(source, options.sourceToken);
    const send = repository(destination, options.releaseToken);
    const tag = "v" + version;
    const prerelease = version.includes("-beta.");
    const marker = "<!-- desktop " + sha + " build " + build + " -->";
    const repo = await send("");
    if (repo.visibility !== "public") {
        throw new Error("Updates require a public release repository");
    }
    let release = await findRelease(send, tag);
    if (release && (!release.body?.trimEnd().endsWith(marker) || release.prerelease !== prerelease)) {
        throw new Error("Existing release belongs to another build");
    }
    const ref = "/git/ref/tags/" + tag;
    const oldTag = await read(ref, "GET", undefined, true);
    if (oldTag && oldTag.object.sha !== sha) {
        throw new Error("Source tag belongs to another commit");
    }
    if (release && !release.draft) {
        if (
            !oldTag ||
            !assets.every((file) =>
                release!.assets.some((a) => a.name === file.name && a.state === "uploaded" && a.size > 0 && a.digest),
            )
        ) {
            throw new Error("Published release is incomplete");
        }
        return "already published";
    }
    // A separate public download repository has its own commit graph.
    const external = source !== destination;
    const target = external
        ? (release?.target_commitish ?? (await send("/commits/" + encodeURIComponent(repo.default_branch))).sha)
        : sha;
    const existing = external ? await send(ref, "GET", undefined, true) : oldTag;
    if (
        (external && existing && (!release || existing.object.sha !== target)) ||
        (release && release.target_commitish !== target)
    ) {
        throw new Error("Release target mismatch");
    }

    if (release) {
        checkDraft(release);
    }
    if (!oldTag) {
        await read("/git/refs", "POST", { ref: "refs/tags/" + tag, sha });
    }
    if (!release) {
        const draft: Release = await send("/releases", "POST", {
            tag_name: tag,
            target_commitish: target,
            name: "Get Hired " + version,
            prerelease,
            draft: true,
            body: notes + "\n\n" + marker,
        });
        checkDraft(draft);
        release = draft;
    }
    const path = "/releases/" + release.id;
    function checkDraft(draft: Release) {
        if (
            draft.draft !== true ||
            !Number.isSafeInteger(draft.id) ||
            draft.id <= 0 ||
            draft.tag_name !== tag ||
            draft.target_commitish !== target ||
            draft.prerelease !== prerelease ||
            !draft.body?.trimEnd().endsWith(marker) ||
            !Array.isArray(draft.assets) ||
            draft.assets.some(
                (a: Uploaded | null) =>
                    !a || !Number.isSafeInteger(a.id) || a.id <= 0 || !assets.some((file) => file.name === a.name),
            ) ||
            new Set(draft.assets.map((asset) => asset.id)).size !== draft.assets.length ||
            new Set(draft.assets.map((asset) => asset.name)).size !== draft.assets.length
        ) {
            throw new Error("Unexpected draft or assets");
        }
    }
    for (const file of assets) {
        const old = release.assets.find((a) => a.name === file.name);
        if (old && matches(old, file)) {
            continue;
        }
        if (old) {
            await send("/releases/assets/" + old.id, "DELETE");
        }
        await send(path + "/assets?name=" + encodeURIComponent(file.name), "POST", await openAsBlob(file.path));
    }
    const uploaded: Release = await send(path);
    checkDraft(uploaded);
    for (const file of assets) {
        if (!uploaded.assets.some((a) => a.name === file.name && matches(a, file))) {
            throw new Error("Unverified release asset " + file.name);
        }
    }
    if ((await read(ref)).object.sha !== sha) {
        throw new Error("Source tag moved");
    }
    const latest = await send("/releases/latest", "GET", undefined, true);
    const main = await read("/contents/apps/desktop/version.json?ref=main");
    const current = parseVersion(Buffer.from(main.content, "base64").toString("utf8"));
    const promote = canPromote(options, current, latest?.tag_name);
    await send(path, "PATCH", { draft: false, make_latest: String(promote) });
    return promote ? "published as Latest" : "published without changing Latest";
}
