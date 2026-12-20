/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Main
 * @description Context
 */

import type { PageContext, PageKind } from "@get-hired/browser-core";

// Keep the posting and other internal observations out of both IPC paths.
export function pageContext({ version, kind, document, scope, method }: PageContext, automatic?: string): PageContext {
    return { version, kind, document, scope, ...(method && { method }), ...(automatic && { automatic }) };
}

// Runs in the isolated main frame. Read labels and structure only. DOM references
// stay in this world and are never serialized into browser or agent results.
export function classifyPage() {
    const visible = (e: Element) =>
        !e.closest("[inert],[hidden],[aria-hidden=true]") &&
        e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
        e.getClientRects().length > 0;
    const all = <T extends HTMLElement>(root: ParentNode, selector: string) =>
        Array.from(root.querySelectorAll<T>(selector)).filter(visible);
    const text = (node: HTMLElement) =>
        (
            node.innerText ||
            node.getAttribute("aria-label") ||
            (node instanceof HTMLInputElement && node.type === "submit" ? node.getAttribute("value") : "") ||
            ""
        )
            .trim()
            .replace(/\s+/g, " ")
            .slice(0, 180);
    const dialog = all(document, "dialog[open],[role=dialog],[aria-modal=true]").at(-1);
    const root = dialog ?? document.body;
    const state = globalThis as typeof globalThis & { documentKey?: string };
    const key = (state.documentKey ??= crypto.randomUUID());
    const headings = (area: HTMLElement) => all(area, "h1,h2,h3,legend,[role=heading]").map(text).join(" ");
    const buttons = (area: HTMLElement) => all(area, "button,[role=button],input[type=submit]");
    const actions = (area: HTMLElement) => buttons(area).map(text).join(" ");
    const title = headings(root);
    const controls = all<HTMLInputElement>(root, "input:not([type=hidden])");
    const passwords = controls.filter((e) => e.type === "password");
    const otp = controls.some((e) =>
        /one-time-code|verification.?code|\botp\b/i.test(
            [e.autocomplete, e.name, e.id, e.getAttribute("aria-label")].join(" "),
        ),
    );
    const host = location.hostname;
    let platform: string | undefined;
    if (/(^|\.)(myworkdayjobs|myworkdaysite)\.com$/.test(host)) {
        platform = "Workday";
    } else if (/(^|\.)greenhouse\.io$/.test(host)) {
        platform = "Greenhouse";
    } else if (/(^|\.)lever\.co$/.test(host)) {
        platform = "Lever";
    } else if (/(^|\.)ashbyhq\.com$/.test(host)) {
        platform = "Ashby";
    } else {
        platform = undefined;
    }
    function info(kind: PageKind, area = root, boardForm = false) {
        return { kind, key, area, platform, boardForm };
    }
    if (
        /\/(?:verify|verification|reset-password|forgot-password)(?:\/|$)/i.test(location.pathname) ||
        otp ||
        /verify (your )?(identity|email|account)|two.factor|multi.factor|verification code|enter (the )?code|验证码|reset (your )?password|forgot (your )?password/i.test(
            title,
        )
    ) {
        return info("verify");
    }
    const login = /^(sign ?in|log ?in|登录)$/i;
    const register = /create (an? )?account|sign ?up|register|注册/i;
    const credential =
        passwords[0] ??
        controls.find((e) => e.autocomplete === "username" || e.autocomplete === "email" || e.type === "email");
    const area = credential?.form ?? root;
    const authTitle = headings(area) || title;
    const authActions = buttons(area);
    // Workday can put a header sign-in button and applicant email outside any form.
    const guest =
        area === document.body &&
        !passwords.length &&
        !dialog &&
        /my information|application questions|step \d+ of \d+|apply for this job|job application/i.test(title) &&
        controls.length > 1 &&
        authActions.some((e) => /^(next|save and continue|submit application)$/i.test(text(e)));
    const enter = authActions.find((e) => login.test(text(e)) && !guest);
    const create = authActions.find((e) => register.test(text(e)) && !guest);
    const emails = controls.filter(
        (e) =>
            area.contains(e) &&
            (e.type === "email" ||
                (e.type === "text" &&
                    /email|user.?name/i.test(
                        [e.autocomplete, e.name, e.id, e.getAttribute("aria-label"), e.placeholder].join(" "),
                    ))),
    );
    const secret = passwords.filter((e) => area.contains(e));
    const signingUp =
        /\/(?:register|sign-?up|create-account)(?:\/|$)/i.test(location.pathname) ||
        secret.some((e) => e.autocomplete === "new-password") ||
        secret.length > 1 ||
        (!!create && !enter) ||
        (register.test(authTitle) && !enter);
    if (
        secret.length ||
        (emails.length &&
            (enter ||
                create ||
                /^(sign ?in|log ?in|create account|continue with (email|candidate profile))/i.test(authTitle)))
    ) {
        const kind = signingUp ? "register" : "sign-in";
        const user = emails.length === 1 ? emails[0] : undefined;
        const canIdentify = user && secret.length <= (signingUp ? 2 : 1);
        const loginMethod = secret.length ? "password" : "email";
        const method = canIdentify ? loginMethod : undefined;
        return { ...info(kind, area), user, secret, enter, method } as const;
    }
    if (
        /application (has been |was )?(submitted|received|complete\b)|thank you for (your application|applying)|thanks for applying|申请已提交/i.test(
            title,
        )
    ) {
        return info("submitted");
    }
    let selector;
    if (platform === "Workday") {
        selector =
            '[data-automation-id="jobApplicationPage"],[data-automation-id="applicationPage"],[data-automation-id="applyFlowPage"]';
    } else if (platform === "Greenhouse") {
        selector = '#application_form,#application-form,form[action*="/applications"]';
    } else if (platform === "Lever") {
        selector = '#application-form,form[data-qa="application-form"],form[action$="/apply"]';
    } else if (platform === "Ashby") {
        selector = '.ashby-application-form-container,form[data-testid="application-form"],.ashby-application-form';
    } else {
        selector = "";
    }
    const applications = selector
        ? all(root, selector).filter((node) =>
              node.querySelector(
                  'input,textarea,select,[role=combobox],button[id^="primaryQuestionnaire--"][aria-haspopup=listbox]',
              ),
          )
        : [];
    const application = applications[0];
    if (application && !passwords.length) {
        // Only a single platform-specific root in the main document can
        // establish the application stage without another decision.
        return info("application", application, applications.length === 1 && !dialog && window === window.top);
    }
    for (const group of [...all(root, "form,[role=form]"), root]) {
        const inputs = all<HTMLInputElement>(group, "input,textarea,select,[role=combobox],[role=radio]");
        if (!inputs.length && !all(group, 'button[type="button"]').some((b) => /^add\b/i.test(text(b)))) {
            continue;
        }
        const name = [
            headings(group),
            group.getAttribute("aria-label"),
            group.id,
            group.getAttribute("data-automation-id"),
        ].join(" ");
        const action = actions(group);
        if (
            /newsletter|job alerts?|subscribe|payment details|contact us|search jobs/i.test(name + " " + action) &&
            !/submit application|apply for this (job|position)/i.test(name + " " + action)
        ) {
            continue;
        }
        if (
            platform &&
            group.matches("form") &&
            inputs.length &&
            !passwords.length &&
            ((platform === "Workday" &&
                /\/apply\b/i.test(location.pathname) &&
                group.querySelector("[data-automation-id]")) ||
                (platform === "Ashby" && /\/application\/?$/i.test(location.pathname)) ||
                (platform === "Lever" &&
                    /\/apply\/?$/i.test(location.pathname) &&
                    group.querySelector(".application-question")) ||
                (platform === "Greenhouse" && group.querySelector("#first_name,#last_name,#resume")))
        ) {
            return info("application", group);
        }
        const fields = inputs
            .map((e) =>
                [
                    e.name,
                    e.id,
                    e.getAttribute("aria-label"),
                    e.getAttribute("data-automation-id"),
                    e.labels?.[0]?.textContent.slice(0, 100),
                ].join(" "),
            )
            .join(" ");
        const resume = /résumé|resume|\bcv\b|cover letter/i.test(fields + " " + name);
        const history =
            /work.?experience|employment history|work authorization|education history|why (this|are you interested)|工作经历/i.test(
                fields + " " + name,
            );
        if (
            /submit (my |your )?application|apply for (this )?(job|position|role)|job.?application|application.?form|easy apply|提交申请/i.test(
                name + " " + action,
            ) ||
            (resume && (inputs.length > 1 || history)) ||
            (history && /save and continue|next step/i.test(action))
        ) {
            return info("application", group);
        }
        if (
            /(my information|my experience|application questions|voluntary disclosures|self.identif|step \d+ of \d+|eligibility|personal information)/i.test(
                name,
            ) &&
            /\b(next|continue|save and continue|review)\b/i.test(action)
        ) {
            return info("step", group);
        }
    }
    if (
        /^(sign ?in|log ?in|登录)\b/i.test(title) ||
        /\/(login|sign-?in|oauth2?|authorize)(\/|$)/i.test(location.pathname)
    ) {
        return info("sign-in");
    }
    if (
        /\/(register|sign-?up|create-account)(\/|$)/i.test(location.pathname) ||
        /^(create (an? )?account|register|sign up)/i.test(title)
    ) {
        return info("register");
    }
    // Between Workday steps the progress indicator can outlive the form.
    // Keep the session linked but expose only the indicator during this gap.
    if (platform === "Workday" && !dialog && !passwords.length && /\/apply\b/i.test(location.pathname)) {
        const steps = all(root, "main [data-automation-id=progressBar] [data-automation-id=progressBarActiveStep]");
        if (steps.length === 1 && steps[0] && /\bstep \d+ of \d+\b/i.test(text(steps[0]))) {
            return info("step", steps[0]);
        }
    }
    return info("ordinary");
}
