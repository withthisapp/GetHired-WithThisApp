/**
 * @author GetHired Contributors
 * @package Browser Navigation
 * @namespace Test
 * @description Navigation Test
 */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { environmentInput, secureURL } from "../src/url.ts";

test("navigation rejects local resources, script execution and misleading credentials", () => {
    for (const input of [
        "file:///etc/hosts",
        "javascript:alert(1)",
        "data:text/html,hi",
        "http://jobs.example",
        "https://jobs.example@other.example",
        "invalid",
    ]) {
        assert.equal(secureURL(input), undefined, input);
    }
    const link = "https://careers.example/jobs/2?source=a%2Fb#apply";
    assert.equal(secureURL(link), link);
});

test("Environment separates messages from HTTPS navigation and rejected addresses", () => {
    for (const input of ["careers.example/jobs", "https://careers.example/jobs?token=private"]) {
        assert.deepEqual(environmentInput(input), {
            kind: "link",
            url: new URL(input.startsWith("https:") ? input : "https://" + input).href,
        });
    }
    for (const input of [
        "http://jobs.example",
        "https://me:password@jobs.example",
        "https:/broken",
        "file:///local",
        "javascript: alert(1)",
        "jobs.example:bad",
        "See https://jobs.example/?code=private",
        "?token=secret",
    ]) {
        assert.equal(environmentInput(input).kind, "invalid", input);
    }
    assert.equal(environmentInput("  ").kind, "empty");
    for (const message of [
        "帮我润色工作经历",
        "How can I describe my Node.js work?",
        "What is Node.js?",
        "Rewrite this: Built a cache.",
    ]) {
        assert.deepEqual(environmentInput(" " + message + " "), { kind: "message", message });
    }
});
