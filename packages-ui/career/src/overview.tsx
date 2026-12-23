/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Root
 * @description Overview
 */

import { entryKinds, type CareerProfile, type EntryKind } from "@get-hired/career-profile";
import { applicationDetails, ContactFields } from "./contacts.tsx";
import type { ContactInfo } from "./state.ts";
import { SudoButton } from "@sudoui-react/button/styled";
import {
    Award,
    BriefcaseBusiness,
    ChevronRight,
    FolderGit2,
    GraduationCap,
    Link2,
    Mail,
    MapPin,
    Pencil,
    Phone,
    Tags,
    UserRound,
} from "lucide-react";
import { useState } from "react";

export const sections = {
    work: { title: "Work experience", icon: BriefcaseBusiness, hint: "Employers, roles and contributions" },
    project: { title: "Projects", icon: FolderGit2, hint: "Independent and work projects" },
    education: { title: "Education", icon: GraduationCap, hint: "Schools, degrees and coursework" },
    certification: { title: "Certifications", icon: Award, hint: "Credentials, issuers and dates" },
    library: { title: "Skills", icon: Tags, hint: "Skills, technologies and competencies" },
};

export function Sections({
    profile,
    visit,
}: {
    profile: CareerProfile;
    visit: (section: EntryKind | "library") => void;
}) {
    return (
        <section className="cp-panel cp-sections">
            <h2>Profile sections</h2>
            {([...entryKinds, "library"] as const).map((kind) => {
                const { title, icon: Icon, hint } = sections[kind];
                const count =
                    kind === "library"
                        ? profile.tags.length
                        : profile.experiences.filter((e) => e.kind === kind).length;
                return (
                    <button
                        type="button"
                        key={kind}
                        onClick={() => void visit(kind)}
                    >
                        <Icon size={19} />
                        <span>
                            <strong>{title}</strong>
                            <small>{hint}</small>
                        </span>
                        <b>{count}</b>
                        <ChevronRight size={16} />
                    </button>
                );
            })}
        </section>
    );
}

export function PersonalInfo({ info, pending, edit }: { info: ContactInfo; pending: boolean; edit: () => void }) {
    const d = info.details;
    if (!d) {
        return d === null ? (
            <p role="alert">
                Could not load contact details.{" "}
                <button
                    type="button"
                    className="cp-link"
                    onClick={() => void info.load()}
                >
                    Retry
                </button>
            </p>
        ) : (
            <p role="status">Loading contact details…</p>
        );
    }
    const name = d.fullName?.trim() || [d.firstName, d.lastName].filter(Boolean).join(" ").trim();
    const location = [d.city, d.region, d.country].filter(Boolean).join(", ");
    const links = [d.website && "Website", d.linkedIn && "LinkedIn", d.github && "GitHub"].filter(Boolean);
    const empty = !Object.values(d).some((value) => {
        if (typeof value === "string") {
            return value.trim();
        }
        if (Array.isArray(value)) {
            return value.length;
        }
        return !!value;
    });
    return (
        <section
            className="cp-panel cp-person"
            aria-label="Personal information"
        >
            <div
                className="cp-avatar"
                aria-hidden="true"
            >
                {name ? (
                    name
                        .split(/\s+/)
                        .slice(0, 2)
                        .map((w) => w[0])
                        .join("")
                        .toUpperCase()
                ) : (
                    <UserRound size={26} />
                )}
            </div>
            <div>
                <h2>{name || "Personal information"}</h2>
                {d.headline && <p>{d.headline}</p>}
                {empty && !pending && <p>Importing a resume can fill in your contact details.</p>}
                <div className="cp-contact">
                    {location && (
                        <span>
                            <MapPin size={14} />
                            {location}
                        </span>
                    )}
                    {d.email && (
                        <span>
                            <Mail size={14} />
                            {d.email}
                        </span>
                    )}
                    {d.phone && (
                        <span>
                            <Phone size={14} />
                            {d.phone}
                        </span>
                    )}
                    {!!links.length && (
                        <span>
                            <Link2 size={14} />
                            {links.join(" · ")}
                        </span>
                    )}
                </div>
            </div>
            <button
                type="button"
                className="cp-link"
                onClick={edit}
            >
                <Pencil size={14} />
                {empty ? "Add details" : "Edit details"}
            </button>
        </section>
    );
}

export function DetailsEditor({ info, close }: { info: ContactInfo; close: (saved: boolean) => void }) {
    const [original] = useState(info.details);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const stale = !original || original !== info.details;
    return (
        <form
            className="cp-panel cp-editor cp-library"
            autoComplete="off"
            onSubmit={(e) => {
                void (async () => {
                    e.preventDefault();
                    if (busy || stale) {
                        return;
                    }
                    const data = applicationDetails(e.currentTarget);
                    setBusy(true);
                    try {
                        if (!(await info.save(data))) {
                            throw new Error();
                        }
                        close(true);
                    } catch {
                        setError("Could not save details. Check the fields and try again.");
                    } finally {
                        setBusy(false);
                    }
                })().catch(reportError);
            }}
        >
            <p>
                Shared with Assistant → My details. Only selected contact fields appear on resumes. Stored on this
                device without extra encryption. Clear a field and save to remove it.
            </p>
            <div className="ap-editor">
                <ContactFields
                    details={original ?? {}}
                    disabled={busy}
                />
            </div>
            {stale && (
                <p role="alert">
                    Details changed elsewhere. Copy any edits, cancel and reopen to see the latest values.
                </p>
            )}
            {error && <p role="alert">{error}</p>}
            <div className="cp-actions">
                <SudoButton
                    type="button"
                    variant="ghost"
                    isDisabled={busy}
                    onClick={() => void close(false)}
                >
                    Cancel
                </SudoButton>
                <SudoButton
                    type="submit"
                    isDisabled={busy || stale}
                >
                    Save details
                </SudoButton>
            </div>
        </form>
    );
}
