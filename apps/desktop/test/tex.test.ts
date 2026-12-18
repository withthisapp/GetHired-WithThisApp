/**
 * @author GetHired Contributors
 * @package Desktop
 * @namespace Test
 * @description Tex Test
 */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { texText } from "../src/main/tex/template.ts";

test("profile text cannot introduce TeX commands, comments or ^^ escapes", () => {
    const text = texText("  \\input{secret}^^5cwrite18{bad}\n50% #1 & $x_y~中文");
    assert.equal(
        text,
        "\\char92{}input\\char123{}secret\\char125{}\\char94{}\\char94{}5cwrite18\\char123{}bad\\char125{} " +
            "50\\char37{} \\char35{}1 \\char38{} \\char36{}x\\char95{}y\\char126{}{\\cjk 中\\allowbreak{}文}",
    );
});
