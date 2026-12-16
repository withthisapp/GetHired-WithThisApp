/**
 * @author GetHired Contributers
 * @package Scripts
 * @namespace Scripts_Testing
 * @description Fixture
 */

const { app, session } = require("electron");

// Install the mock before the desktop window requests LinkedIn on startup.
app.whenReady().then(() => {
    session.defaultSession.protocol.handle("https", () => new Response(
        '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle cx="8" cy="8" r="8" fill="teal"/></svg>',
        { headers: { "content-type": "image/svg+xml" } },
    ));
    session.fromPartition("persist:applications").protocol.handle("https", request => {
        const agent = encodeURIComponent(request.headers.get("user-agent") ?? "");
        const title = new URL(request.url).hostname === "www.linkedin.com" ? "Job search" : "Employer application";
        const body = '<input id="answer"><a href="https://apply.example/form" target="_blank">Apply</a>';
        return new Response('<title>' + title + '</title><body data-agent="' + agent + '">' + body, {
            headers: { "content-type": "text/html" },
        });
    });
});
require("../../apps/desktop/dist/main.cjs");
