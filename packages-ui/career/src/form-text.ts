/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Root
 * @description Form Text
 */

export function formText(value: FormDataEntryValue | null | undefined) {
    return typeof value === "string" ? value : "";
}
