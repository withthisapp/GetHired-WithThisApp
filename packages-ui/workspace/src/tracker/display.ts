/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Tracker
 * @description Display
 */

import type { Tracked } from "@get-hired/career-application";

export const createDateFormatter = () =>
    new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format;

export const due = (record: Tracked, today: string) => !!record.followUp && record.followUp <= today;
export const company = (item: Tracked) =>
    item.employer || (item.url ? new URL(item.url).hostname : "Company unspecified");
