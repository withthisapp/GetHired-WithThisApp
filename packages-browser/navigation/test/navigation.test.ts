/**
 * @author GetHired Contributers
 * @package Browser Navigation
 * @namespace Test
 * @description Navigation Test
 */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { secureURL } from "../src/url.ts";

test("navigation rejects local resources, script execution and misleading credentials", () => {
    for (const input of ["file:///etc/hosts", "javascript:alert(1)", "data:text/html,hi",
        "http://jobs.example", "https://jobs.example@other.example", "invalid"]) {
        assert.equal(secureURL(input), undefined, input);
    }
    const link = "https://careers.example/jobs/2?source=a%2Fb#apply";
    assert.equal(secureURL(link), link);
});
