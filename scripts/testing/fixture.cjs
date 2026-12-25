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
    const job = "https://boards.greenhouse.io/example/jobs/42";
    session.fromPartition("public-overviews", { cache: false }).protocol.handle("https", (request) => {
        if (request.url !== job) {
            return new Response(null, { status: 404 });
        }
        return new Response(
            '<h1>Engineer</h1><a href="/example/jobs/42/apply">Apply</a>' +
                '<article class="job-description">Requirements include experience building desktop applications, reviewing code and testing browser workflows.</article>',
            { headers: { "content-type": "text/html" } },
        );
    });
    session.fromPartition("persist:applications").protocol.handle("https", (request) => {
        if (request.url === job + "/apply?utm_source=example") {
            return new Response(
                '<title>Direct application</title><h1>Engineer</h1><a href="/example/jobs/42?utm_source=example">Overview</a>' +
                    '<form id="application_form"><label>City<input id="city" role="combobox" aria-autocomplete="list" aria-controls="towns" aria-expanded="false" required></label>' +
                    '<div id="towns" role="listbox" hidden><div role="option">Madison</div></div>' +
                    '<label>Notes<textarea id="draft"></textarea></label><button>Submit application</button></form>' +
                    `<script>
                        document.querySelector("#draft").value = "Unsent notes";
                        const city = document.querySelector("#city"), towns = document.querySelector("#towns");
                        city.onclick = () => {
                            towns.hidden = false;
                            city.setAttribute("aria-expanded", "true");
                        };
                        towns.onclick = () => {
                            city.value = "Madison";
                            towns.hidden = true;
                            city.setAttribute("aria-expanded", "false");
                            city.dispatchEvent(new Event("change"));
                        };
                    </script>`,
                { headers: { "content-type": "text/html" } },
            );
        }
        const agent = encodeURIComponent(request.headers.get("user-agent") ?? "");
        const title = new URL(request.url).hostname === "www.linkedin.com" ? "Job search" : "Employer application";
        const body = '<input id="answer"><a href="https://apply.example/form" target="_blank">Apply</a>';
        return new Response("<title>" + title + '</title><body data-agent="' + agent + '">' + body, {
            headers: { "content-type": "text/html" },
        });
    });
});
require("../../apps/desktop/dist/main.cjs");
