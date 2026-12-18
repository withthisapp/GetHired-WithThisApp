/**
 * @author GetHired Contributors
 * @package UI Career
 * @namespace Profile
 * @description Check Bullets
 */

import { questionLimit, type CareerProfile, type CareerAPI, type ProfileQuestion } from "@get-hired/career-profile";
import { SudoButton } from "@sudoui-react/button/styled";
import { useEffect, useRef, useState } from "react";

export function CheckBullets({
    profile,
    career,
    done,
}: {
    profile: CareerProfile;
    career: Pick<CareerAPI, "checkProfile" | "cancelProfileCheck">;
    done: (questions?: ProfileQuestion[]) => void;
}) {
    const [ids, setIds] = useState<string[]>([]);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");
    const bullets = profile.facts.filter((f) => f.status === "confirmed" && f.confirmedAt);
    const selected = bullets.filter((f) => ids.includes(f.id)).map(({ id, statement }) => ({ id, statement }));
    const active = useRef(false);
    useEffect(() => {
        active.current = true;
        return () => {
            active.current = false;
            career.cancelProfileCheck();
        };
    }, [career]);
    async function send() {
        setPending(true);
        setError("");
        try {
            const result = await career.checkProfile({
                mode: "send-selected-bullets-to-openai",
                revision: profile.revision,
                selected,
            });
            if (!active.current) {
                return;
            }
            if (!result.ok) {
                setError(result.message);
            } else {
                done(result.questions);
            }
        } catch {
            setError("Could not check the selected bullets. Try again.");
        } finally {
            setPending(false);
        }
    }
    return (
        <section className="cp-editor">
            <h2>Look for missing context and conflicting claims</h2>
            <p>
                Select up to {questionLimit} confirmed bullets. Only the selected texts and their numbers go to OpenAI
                in up to 3 requests. Check for personal or confidential information before sending. Your source notes
                and My details stay local.
            </p>
            <fieldset
                className="cp-pair"
                disabled={pending}
            >
                <legend>Choose the exact text to send</legend>
                {bullets.map((f) => (
                    <label
                        key={f.id}
                        className="cp-check"
                    >
                        <input
                            type="checkbox"
                            checked={ids.includes(f.id)}
                            disabled={!ids.includes(f.id) && ids.length >= questionLimit}
                            onChange={(e) =>
                                void setIds(e.target.checked ? [...ids, f.id] : ids.filter((id) => id !== f.id))
                            }
                        />
                        <span>{f.statement}</span>
                    </label>
                ))}
            </fieldset>
            {error && (
                <p
                    role="alert"
                    className="cp-error"
                >
                    {error}
                </p>
            )}
            <div className="cp-actions">
                <SudoButton
                    type="button"
                    variant="ghost"
                    onClick={() => void done()}
                >
                    {pending ? "Cancel check" : "Back"}
                </SudoButton>
                <SudoButton
                    type="button"
                    isDisabled={!ids.length || pending}
                    onClick={() => void send()}
                >
                    {pending ? "Checking…" : "Send selected to OpenAI (" + ids.length + ")"}
                </SudoButton>
            </div>
        </section>
    );
}
