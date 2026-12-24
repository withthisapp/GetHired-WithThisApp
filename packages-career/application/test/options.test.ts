/**
 * @author GetHired Contributors
 * @package Career Application
 * @namespace Test
 * @description Options Test
 */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
    fieldPolicy,
    historyValue,
    optionPlan,
    placeKey,
    suggestField,
    suggestedValue,
    type Field,
    type HistoryEntry,
} from "../src/index.ts";

const university = "University of Illinois Urbana-Champaign";
const entry: HistoryEntry = {
    kind: "education",
    title: "Bachelor of Science",
    organization: university,
    start: "2021-09",
    end: "2025-06",
    description: "",
    location: undefined,
    role: undefined,
    url: undefined,
    area: undefined,
    score: undefined,
};
const school: Field = {
    id: "school",
    label: "School",
    section: "education",
    kind: "select",
    control: "combobox",
    custom: true,
    autocomplete: "",
    options: [{ text: "Popular University", value: "default" }],
};

test("searchable history can query past recommendations without accepting the wrong campus", () => {
    const value = historyValue(school, entry);
    assert.equal(value, university);
    assert.ok(fieldPolicy(school).canBatch(value));
    const { queries, matches } = optionPlan(school.label, value, placeKey);
    assert.deepEqual(queries, [university, "University of Illinois", "UIUC"]);
    assert.ok(matches("University of Illinois Urbana–Champaign"));
    assert.ok(matches("University of Illinois at Urbana-Champaign"));
    assert.ok(!matches("University of Illinois Chicago"));
    assert.ok(!matches("University of Illinois at Chicago"));
    assert.ok(!matches("University of Illinois"));
    assert.ok(!matches("UIUC"));
    const closed = { ...school, control: "dropdown" } as const;
    assert.equal(historyValue(closed, entry), "");
    assert.ok(!fieldPolicy(closed).canFill(value));
    assert.equal(historyValue({ ...closed, virtual: true }, entry), value);
});

test("a campus connector is optional only for a unique school with the same full name", () => {
    const alias = "University of Illinois at Urbana-Champaign";
    const field = { ...school, options: [{ text: alias, value: "1" }] };
    assert.equal(historyValue(field, entry), alias);
    field.options.push({ text: university, value: "2" });
    assert.equal(historyValue(field, entry), "");
    assert.ok(!fieldPolicy(field).canBatch(university));
    assert.ok(!optionPlan("Company", university, placeKey).matches(alias));
    const { matches } = optionPlan("Institution", "State University at River Park", placeKey);
    assert.ok(matches("State University River Park"));
    assert.ok(!matches("State University River at Park"));
    assert.ok(!matches("State University at Park River"));
});

test("aliases respect the field and never resolve multiple matching candidates", () => {
    const degree = { ...school, label: "Degree", options: [{ text: "B.S.", value: "1" }] };
    assert.equal(historyValue(degree, entry), "B.S.");
    degree.options.push({ text: "Bachelor of Science", value: "2" });
    assert.equal(historyValue(degree, entry), "");
    assert.ok(!fieldPolicy(degree).canBatch("B.S."));
    assert.ok(!optionPlan("School", "B.S.", placeKey).matches("Bachelor of Science"));
    const location = optionPlan("Location", "New York, NY, United States", placeKey);
    assert.ok(location.matches("New York City, New York, United States"));
    assert.ok(!location.matches("New York, United States"));
    assert.ok(!location.matches("New York City, New York, Canada"));
    assert.ok(!optionPlan("City", "Kansas, MO, US", placeKey).matches("Kansas City, Missouri, US"));
    const city = optionPlan("City", "Chicago, Illinois, United States", placeKey);
    assert.ok(city.matches("Chicago, IL"));
    assert.ok(!city.matches("Chicago"));
    assert.ok(optionPlan("Country", "CA", placeKey).matches("Canada"));
    assert.ok(!optionPlan("Country", "CA", placeKey).matches("California"));
    assert.ok(optionPlan("State", "CA", placeKey).matches("California"));
    assert.ok(!optionPlan("Country phone code", "United States +1", placeKey).matches("Canada (+1)"));
});

test("multi-select additions require an explicit choice after the first selection", () => {
    const field: Field = { ...school, control: "multi", appendable: true };
    const item = suggestField(field, undefined, undefined, {}, [], undefined, {}, [entry]);
    assert.equal(item.value, "");
    assert.ok(!item.policy.canBatch(university));
    assert.ok(item.policy.canFill(university));
});

test("calendar controls only consume a known date at the requested precision", () => {
    const day: Field = { ...school, kind: "date", label: "Start date", control: "date" };
    const month = { ...day, kind: "month" };
    assert.equal(historyValue(day, entry), "");
    assert.equal(historyValue(month, entry), "2021-09");
    assert.equal(suggestedValue(day, "2024-02-29"), "2024-02-29");
    assert.equal(suggestedValue(month, "2024-02-29"), "2024-02");
    assert.ok(!fieldPolicy(day).canFill("2023-02-29"));
    assert.ok(!fieldPolicy(month).canBatch("2024-13"));
});
