/**
 * @author GetHired Contributors
 * @package Scripts
 * @namespace Scripts_Testing
 * @description Fixture
 */

const { app, session } = require("electron");
const { writeFileSync } = require("node:fs");
const { join } = require("node:path");

// Electron's native exception dialog blocks unattended runs, including app.close().
process.on("uncaughtException", (error) => {
    writeFileSync(join(app.getPath("userData"), "smoke-error.log"), error.stack || String(error));
    app.exit(1);
});

// Install the isolated browser pages before the desktop window restores any tabs.
app.whenReady().then(() => {
    session.defaultSession.protocol.handle(
        "https",
        () =>
            new Response(
                '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle cx="8" cy="8" r="8" fill="teal"/></svg>',
                { headers: { "content-type": "image/svg+xml" } },
            ),
    );
    session.fromPartition("persist:applications").protocol.handle("https", (request) => {
        const agent = encodeURIComponent(request.headers.get("user-agent") ?? "");
        const title = new URL(request.url).hostname === "www.linkedin.com" ? "Job search" : "Employer application";
        const body = '<input id="answer"><a href="https://apply.example/form" target="_blank">Apply</a>';
        return new Response("<title>" + title + '</title><body data-agent="' + agent + '">' + body, {
            headers: { "content-type": "text/html" },
        });
    });
});
require("../../apps/desktop/dist/main.cjs");
