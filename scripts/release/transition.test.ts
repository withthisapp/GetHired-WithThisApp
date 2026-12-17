/**
 * @author GetHired Contributers
 * @package Scripts
 * @namespace Scripts_Release
 * @description Transition Test
 */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { advanced } from "./transition.ts";

test("a release requires both counters to advance and migration alone never publishes", () => {
    const old = { version: "1.9.0", build: 7 };
    assert.equal(advanced(old, old), false);
    assert.throws(() => advanced(old, { version: "1.10.0", build: 7 }));
    assert.throws(() => advanced(old, { version: "1.9.0-beta.2", build: 8 }));
    assert.throws(() => advanced(old, { version: "1.9.0", build: 8 }));
    assert.ok(advanced(old, { version: "1.10.0-beta.1", build: 8 }));
});
