/**
 * @author GetHired Contributors
 * @package Career Application
 * @namespace Root
 * @description Options
 */

// Serialized into the isolated world. Shorter searches can reveal candidates,
// but acceptance always compares the full target with the displayed option.
export function optionPlan(label: string, value: string, normalize: (s: string) => string) {
    const name = label
        .trim()
        .replace(/[＊*✱:]+$/, "")
        .trim();
    const city = /^(city|(?:current |full )?location( \(city\))?|where are you currently located\??)$/i.test(name);
    const country = /^(?:country|(?:what is your )?current country of residence\??)$/i.test(name);
    const region = /^(?:state|province|state(?: or |\s*\/\s*)province)$/i.test(name);
    const phone = /^country phone code$|^phone country and dial code$/i.test(name);
    const school = /^(?:university|school(?: or university)?|institution)(?: name)?$/i.test(name);
    const employer = /^(?:current )?(?:company|employer|organization)(?: name)?$/i.test(name);
    const degree = /^(?:highest )?(?:degree|qualification)(?: type)?$/i.test(name);
    const countries =
        country || phone ? new Intl.DisplayNames(["en"], { type: "region", fallback: "none" }) : undefined;
    const plain = (text: string) => text.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
    function key(text: string) {
        const part = plain(text);
        if (countries) {
            const dial = phone ? (part.match(/\(?\+\d+\)?$/)?.[0] ?? "") : "";
            const code = part
                .slice(0, part.length - dial.length)
                .replace(/\./g, "")
                .trim();
            let place = code;
            if (/^(usa?|united states of america)$/.test(code)) {
                place = "united states";
            } else if (code === "uk") {
                place = "united kingdom";
            } else if (/^[a-z]{2}$/.test(code)) {
                place = countries.of(code.toUpperCase())?.toLowerCase() ?? code;
            }
            return place + dial.replace(/[()]/g, "");
        }
        if (region || (city && part.includes(","))) {
            return normalize(part);
        }
        if (degree) {
            const short = part.replace(/\./g, "");
            if (/^(bachelor(?:['’]?s)?(?: degree)?|baccalaureate)$/.test(short)) {
                return "bachelor";
            }
            if (/^(bsc?|bachelor of science)$/.test(short)) {
                return "bachelor of science";
            }
            if (/^(msc?|master of science)$/.test(short)) {
                return "master of science";
            }
            if (/^(phd|doctor of philosophy)$/.test(short)) {
                return "doctor of philosophy";
            }
        }
        if (employer) {
            return part.replace(/,?\s+(incorporated|inc\.?|corporation|corp\.?)$/, (_, form: string) =>
                form.startsWith("inc") ? " inc" : " corp",
            );
        }
        return school ? part.replace(/[\s‐‑–—-]+/g, " ") : part;
    }
    // Drop a single connector on one side only. Moving "at" can change
    // the boundary between the institution name and the campus.
    function campusAlias(text: string) {
        const words = text.split(" ");
        const at = words.indexOf("at");
        if (
            at < 2 ||
            at === words.length - 1 ||
            at !== words.lastIndexOf("at") ||
            words[at - 1] === "of" ||
            !words.slice(0, at).some((word) => /^(university|college|institute)$/.test(word))
        ) {
            return;
        }
        words.splice(at, 1);
        return words.join(" ");
    }
    const target = key(value);
    const alias = school ? campusAlias(target) : undefined;
    // Some lists disambiguate a city from its namesake state. Compare
    // all three components and never reduce "City" in unrelated names.
    function qualifiedCity(text: string) {
        const parts = plain(text)
            .split(",")
            .map((p) => p.trim());
        const locality = parts[0];
        return (
            parts.length === 3 &&
            !!parts[1] &&
            !!parts[2] &&
            locality === parts[1] + " city" &&
            normalize([parts[1], parts[1], parts[2]].join(",")) === target
        );
    }
    const matches = (text: string) => {
        const candidate = key(text);
        return (
            !!target &&
            (candidate === target ||
                (city && qualifiedCity(text)) ||
                (school && (candidate === alias || campusAlias(candidate) === target)) ||
                (city && target.endsWith(",us") && target.split(",").length === 3 && candidate + ",us" === target))
        );
    };
    const queries = new Set<string>();
    if (city) {
        queries.add(value.split(",")[0]!.trim());
    }
    queries.add(value.trim());
    if (school) {
        const words = value.trim().split(/[\s‐‑–—-]+/);
        queries.add(words.slice(0, 3).join(" "));
        const initials = words
            .filter((word) => !/^(of|the|and|at)$/i.test(word))
            .map((word) => word[0])
            .join("");
        if (initials.length >= 3 && initials.length <= 8) {
            queries.add(initials.toUpperCase());
        }
    } else if (employer) {
        queries.add(value.replace(/,?\s+(incorporated|inc\.?|corporation|corp\.?|llc|ltd\.?)$/i, ""));
    } else if (country || region || degree) {
        queries.add(target);
    } else if (phone) {
        queries.add(value.replace(/\s*\(?\+\d+\)?$/, ""));
    }
    return { queries: [...queries].filter(Boolean), matches };
}
