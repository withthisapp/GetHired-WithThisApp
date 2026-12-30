/**
 * @author GetHired Contributors
 * @package Root
 * @namespace Root
 * @description Stylelint Config
 */

export default {
    extends: ["stylelint-config-recommended"],
    reportDescriptionlessDisables: true,
    reportInvalidScopeDisables: true,
    reportNeedlessDisables: true,
    overrides: [
        {
            files: ["**/*.astro"],
            customSyntax: "postcss-html",
            rules: { "selector-pseudo-class-no-unknown": [true, { ignorePseudoClasses: ["global"] }] },
        },
    ],
};
