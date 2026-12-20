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

// Install the mock before the desktop window restores any tabs.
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
        const forms = {
            "https://session.example/form?jobId=A": `<title>Session jobs</title>
                <h2>Apply for this job</h2><input aria-label="City">`,
            "https://boards.greenhouse.io/embed/application": `<form id="application_form">
                <h2>Step 1 of 2</h2><input aria-label="City" required>
                <input type="file" aria-label="Resume" accept=".pdf">
                <button type="button" onclick="if(this.form.elements[0].value === 'Chicago' &&
                    this.form.elements[1].files[0]?.type === 'application/pdf') this.form.innerHTML=document.querySelector('template').innerHTML">Next</button>
                </form><template><h2>Step 2 of 2</h2><input aria-label="Notice period">
                <button type="submit" onclick="this.remove()">Submit application</button></template>`,
            "https://boards.greenhouse.io/playground/campus": `<form id="application_form">
                <div class="select__control"><input class="select__input" role="combobox" aria-label="Campus"
                    aria-required="true" aria-expanded="false" aria-controls="campuses"
                    onkeydown="if (event.isTrusted && event.key==='ArrowDown') {
                        this.setAttribute('aria-expanded','true'); document.querySelector('#campuses').hidden=false
                    }"><span class="select__single-value"></span></div></form>
                <div role="listbox" id="campuses" hidden><div class="select__option" role="option"
                    onclick="document.querySelector('.select__single-value').textContent=this.textContent;
                        document.querySelector('input').setAttribute('aria-expanded','false');
                        this.parentElement.hidden=true">West</div></div>`,
            "https://jobs.lever.co/playground/apply": `<form data-qa="application-form">
                <div class="location-input"><input name="location" aria-label="Location" required
                    onkeyup="if (event.key.length===1) this.dataset.keys=(this.dataset.keys||'')+event.key;
                        if (this.dataset.keys==='Chicago') setTimeout(() => {
                            document.querySelector('.dropdown-location').textContent='Chicago'
                        }, 450)">
                <input type="hidden" name="selectedLocation">
                <div class="dropdown-results"><div class="dropdown-location"
                    onmousedown="document.querySelector('[name=location]').value=this.textContent;
                        document.querySelector('[name=selectedLocation]').value='chicago-il';
                        this.parentElement.hidden=true">Popular city</div></div></div></form>`,
            "https://example.myworkdayjobs.com/playground/source": `<div data-automation-id="jobApplicationPage">
                <button type="button" name="source" role="combobox" aria-label="How did you hear about us?"
                    aria-required="true" aria-controls="channels" aria-expanded="false" aria-haspopup="listbox"
                    onclick="this.setAttribute('aria-expanded','true'); document.querySelector('#channels').hidden=false">Select one</button>
                <div role="listbox" id="channels" hidden>
                    <div role="option" data-value="other">Other</div>
                    <div role="option" data-value="linkedin-23" onclick="const box=document.querySelector('[name=source]');
                        box.value=this.dataset.value; box.textContent=this.textContent;
                        box.setAttribute('aria-expanded','false'); this.parentElement.hidden=true">Job advertisement - LinkedIn</div>
                </div></div>`,
            "https://example.myworkdayjobs.com/job/Engineer_R42":
                '<h1>Engineer</h1><div data-automation-id="jobPostingDescription">' +
                "Requirements: " +
                "Software engineering experience. ".repeat(8) +
                '</div><a data-automation-id="adventureButton" href="/job/Engineer_R42/apply">Apply</a>',
            "https://example.myworkdayjobs.com/job/Engineer_R42/apply":
                '<a href="/job/Engineer_R42/apply/applyManually">Apply Manually</a>',
            "https://example.myworkdayjobs.com/job/Engineer_R42/apply/applyManually":
                "<header><button>Sign In</button></header><h2>My Information · Step 1 of 5</h2>" +
                '<input aria-label="City"><input name="emailAddress" aria-label="Email✱"><button>Next</button>',
            "https://example.myworkdayjobs.com/apply": `<div data-automation-id="jobApplicationPage">
                <div data-automation-id="workExperience-1"><div data-automation-id="formField-startDate">
                <input aria-label="Month" id="month" name="month" onchange="this.replaceWith(this.cloneNode())">
                <input aria-label="Year" id="year" name="year" onchange="this.value='';this.replaceWith(this.cloneNode())"></div>
                <label><input type="checkbox">I currently work here</label></div></div>`,
            "https://jobs.lever.co/example/cache": `<title>Example - Cache Engineer</title><h1>Cache Engineer</h1>
                <h2>About the job</h2><p>Build services and design Redis infrastructure with the cache platform team.</p>
                <h2>Requirements</h2><ul><li>Experience with production Redis deployments and distributed caching.</li></ul>
                <form><h2>Requirements</h2><p>Private note</p><input value="Do not send"></form>
                <a href="/example/cache/apply">Apply for this job</a>`,
            "https://jobs.lever.co/example/cache/apply": `<title>Cache application</title>
                <form data-qa="application-form" onsubmit="document.title='Submitted';return false">
                <input aria-label="City" required>
                <input type="file" aria-label="Resume" accept=".pdf" required>
                <input type="file" aria-label="Cover Letter" accept=".pdf">
                <button type="submit">Submit application</button></form>`,
            "https://jobs.lever.co/example/platform": `<title>Example - Platform Engineer</title><h1>Platform Engineer</h1>
                <section id="job-details">Requirements: Redis and distributed systems experience. Build backend services
                and developer tools and improve observability across a fleet of production systems.</section>
                <a href="/example/platform/apply">Apply for this job</a>`,
            "https://jobs.lever.co/example/platform/apply": `<title>Platform application</title>
                <form data-qa="application-form" onsubmit="document.title='Submitted';return false">
                <h2>Step 1 of 2</h2><input aria-label="City" required>
                <input type="file" aria-label="Resume" accept=".pdf" required>
                <input type="file" aria-label="Cover Letter" accept=".pdf">
                <input aria-label="Portfolio URL" type="url">
                <button type="button" onclick="this.form.querySelector('h2').textContent='Step 2 of 2';
                    this.replaceWith(document.querySelector('template').content.cloneNode(true))">Next</button></form>
                <template><button type="submit">Submit application</button></template>`,
            "https://jobs.lever.co/test/apply": `<form data-qa="application-form"><div class="application-question">
                <div class="application-label">Full name</div><input name="name"></div></form>`,
            "https://jobs.ashbyhq.com/test/application": `<div class="ashby-application-form-container">
                <div class="ashby-application-form-field-entry"><label>City</label>
                <input role="combobox" aria-controls="options" oninput="document.querySelector('span').hidden=false">
                <div role="listbox" id="options"><span role="option" hidden onclick="document.querySelector('input').value=this.textContent">Chicago</span></div>
                </div></div>`,
        };
        if (forms[request.url]) {
            return new Response(forms[request.url], { headers: { "content-type": "text/html; charset=utf-8" } });
        }
        const body = '<input id="answer"><a href="https://apply.example/form" target="_blank">Apply</a>';
        return new Response("<title>" + title + '</title><body data-agent="' + agent + '">' + body, {
            headers: { "content-type": "text/html" },
        });
    });
});
require("../../apps/desktop/dist/main.cjs");
