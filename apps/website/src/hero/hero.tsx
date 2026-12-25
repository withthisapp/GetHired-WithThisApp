/**
 * @author GetHired Contributors
 * @package Website
 * @namespace Hero
 * @description Hero
 */

import { ButtonLink } from "@gridui/button";
import { FrameSection } from "@gridui/grid";
import { ArrowUpRight } from "lucide-react";

function Landscape() {
    return (
        <div
            className="landscape"
            aria-hidden="true"
        >
            <svg
                viewBox="0 0 400 188"
                className="flight text-link"
                fill="none"
            >
                <path
                    className="trail"
                    stroke="currentColor"
                    strokeDasharray="3.5 3"
                    d="M184 124 C214 123 242 100 245 82 C248 64 220 72 229 88 S257 86 267 78"
                />
                <path
                    className="glint"
                    fill="#ffca63"
                    d="M266 33h2v3h3v2h-3v3h-2v-3h-3v-2h3z"
                />
                <path
                    className="glint"
                    fill="#fffde4"
                    d="M358 45h2v2h2v2h-2v2h-2v-2h-2v-2h2z"
                />
            </svg>
            <img
                className="plane"
                width="112"
                height="71"
                alt=""
                src="/plane.png"
            />
        </div>
    );
}

export function Hero({ repository }: { repository: string }) {
    return (
        <FrameSection
            decoration="nodes"
            aria-labelledby="headline"
        >
            <div className="hero">
                <Landscape />
                <div className="pitch">
                    <h1 id="headline">
                        A browser built
                        <br />
                        for <span className="text-link">getting hired.</span>
                    </h1>
                    <p className="text-balance text-muted">
                        Tailor your resume, autofill forms, and track your applications across job sites.
                    </p>
                    <ButtonLink
                        href={repository}
                        variant="primary"
                        size="large"
                        endIcon={<ArrowUpRight />}
                    >
                        View on GitHub
                    </ButtonLink>
                    <small className="type-supporting mt-gridui-12 text-muted">For macOS, Windows, and Linux</small>
                </div>
            </div>
        </FrameSection>
    );
}
