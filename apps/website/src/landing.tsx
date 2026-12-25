/**
 * @author GetHired Contributors
 * @package Website
 * @namespace Root
 * @description Landing
 */

import { Button, ButtonLink } from "@gridui/button";
import { Disclosure } from "@gridui/disclosure";
import { FrameFooter, FrameHeader, FrameSection, Grid, GridItem, PageFrame, Row, Stack } from "@gridui/grid";
import { MotionReveal } from "@gridui/motion";
import { applyTheme, THEME } from "@gridui/theme";
import { ArrowUp, Columns3, FilePenLine, ListChecks, Moon, Plus, ShieldCheck, Sun } from "lucide-react";
import type { ReactNode } from "react";
import { Hero } from "./hero/hero.tsx";

const repository = "https://github.com/withthisapp/GetHired-WithThisApp";

const features = [
    {
        icon: FilePenLine,
        title: "Tailor your resume",
        copy: "Confirm your experience once. Review the most relevant work for each role, edit your resume, and export a PDF.",
    },
    {
        icon: ListChecks,
        title: "Skip repeated questions",
        copy: "Fill forms across hiring sites with saved answers. Choose which details to reuse and which to keep specific to one job.",
    },
    {
        icon: Columns3,
        title: "Track every application",
        copy: "See where each application stands, which resume you sent, and when to follow up.",
    },
];

const questions = [
    {
        title: "Which sites can I use?",
        answer: "Start on LinkedIn, Indeed, or Glassdoor, or open a job link directly. Get Hired can fill supported forms on Workday, Greenhouse, Lever, and Ashby.",
    },
    {
        title: "Do I need an OpenAI key?",
        answer: "You can browse, save a profile, fill matching fields, and track applications without a key. AI features like tailoring a resume or drafting an answer use your own OpenAI API key and may incur charges.",
    },
    {
        title: "What information goes to OpenAI?",
        answer: "Depending on the task, AI features can send job descriptions, form questions, and relevant career details to OpenAI. Local matches make no AI request. Saved website passwords stay out of AI requests.",
    },
    {
        title: "Where can I download Get Hired?",
        answer: (
            <>
                Installers for macOS, Windows, and Linux will appear on{" "}
                <a href={repository + "/releases"}>GitHub Releases</a>. You can also{" "}
                <a href={repository + "#run-locally"}>run Get Hired from source</a>.
            </>
        ),
    },
];

function changeTheme() {
    const root = document.documentElement;
    const dark =
        root.dataset.theme === "dark" ||
        (root.dataset.theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    applyTheme(dark ? THEME.LIGHT : THEME.DARK, root, {
        setItem: (key, value) => void localStorage.setItem(key, value),
    });
}

function Wordmark() {
    return (
        <span
            className="wordmark"
            role="img"
            aria-label="Get Hired with this app"
        />
    );
}

function Header() {
    return (
        <FrameHeader padding={0}>
            <Row
                className="masthead"
                align="center"
                wrap={false}
                gap={8}
            >
                <Wordmark />
                <nav
                    aria-label="Main"
                    className="ms-auto flex gap-gridui-12 sm:gap-gridui-24 lg:gap-gridui-32"
                >
                    <a href="#features">How it works</a>
                    <a href="#privacy">Privacy</a>
                    <a href="#faq">FAQ</a>
                </nav>
                <Button
                    variant="quiet"
                    layout="icon"
                    aria-label="Toggle light and dark mode"
                    onClick={changeTheme}
                >
                    <Moon
                        className="moon"
                        aria-hidden="true"
                    />
                    <Sun
                        className="sun"
                        aria-hidden="true"
                    />
                </Button>
            </Row>
        </FrameHeader>
    );
}

function Features() {
    return (
        <FrameSection
            id="features"
            aria-label="How it works"
            decoration="nodes"
        >
            <Grid
                columns={{ base: 1, md: 3 }}
                frame="internal"
            >
                {features.map(({ icon: Icon, title, copy }) => (
                    <GridItem
                        key={title}
                        padding={{ base: 24, lg: 32 }}
                        className="feature"
                    >
                        <MotionReveal>
                            <Stack gap={{ base: 12, md: 16 }}>
                                <Icon
                                    className="text-link"
                                    aria-hidden="true"
                                    size={30}
                                    strokeWidth={1.65}
                                />
                                <Stack gap={8}>
                                    <h2 className="type-heading">{title}</h2>
                                    <p className="type-body text-muted">{copy}</p>
                                </Stack>
                            </Stack>
                        </MotionReveal>
                    </GridItem>
                ))}
            </Grid>
        </FrameSection>
    );
}

function DetailsSection({ id, heading, children }: { id: string; heading: ReactNode; children: ReactNode }) {
    return (
        <FrameSection
            id={id}
            aria-labelledby={id + "-title"}
            decoration="nodes"
            paddingInline={{ base: 24, md: 32, lg: 64 }}
            paddingBlock={{ base: 32, md: 48, lg: 64 }}
        >
            <MotionReveal>
                <Grid
                    columns={{ base: 1, md: 12 }}
                    frame="none"
                    gap={{ base: 16, md: 32, lg: 48 }}
                >
                    <GridItem span={{ base: 1, md: 5 }}>
                        <h2
                            className="type-title"
                            id={id + "-title"}
                        >
                            {heading}
                        </h2>
                    </GridItem>
                    <GridItem span={{ base: 1, md: 7 }}>{children}</GridItem>
                </Grid>
            </MotionReveal>
        </FrameSection>
    );
}

function Privacy() {
    return (
        <DetailsSection
            id="privacy"
            heading={
                <>
                    <ShieldCheck
                        className="mb-gridui-16 text-link"
                        size={32}
                        aria-hidden="true"
                    />
                    You decide when to submit.
                </>
            }
        >
            <p className="privacy-copy text-muted">
                Your profile and application history live on your device. Get Hired leaves sensitive questions to you
                and stops before submission so you can check every answer and attachment.
            </p>
        </DetailsSection>
    );
}

function FAQ() {
    return (
        <DetailsSection
            id="faq"
            heading="FAQ"
        >
            <Grid
                columns={1}
                frame="internal"
            >
                {questions.map(({ title, answer }) => (
                    <GridItem key={title}>
                        <Disclosure
                            className="group"
                            summaryClassName="question type-subheading text-foreground hover:text-link"
                            label={
                                <>
                                    {title}
                                    <Plus
                                        className="shrink-0 group-open:rotate-45 motion-safe:transition-transform"
                                        size={18}
                                        aria-hidden="true"
                                    />
                                </>
                            }
                            summaryPaddingInline={0}
                            summaryPaddingBlock={16}
                            contentPadding={0}
                        >
                            <p className="answer type-body pb-gridui-16 text-muted">{answer}</p>
                        </Disclosure>
                    </GridItem>
                ))}
            </Grid>
        </DetailsSection>
    );
}

function Footer() {
    return (
        <FrameFooter
            padding={0}
            decoration="nodes"
        >
            <Row
                className="masthead"
                align="center"
                justify="between"
            >
                <Wordmark />
                <ButtonLink
                    href="#top"
                    variant="quiet"
                    endIcon={<ArrowUp />}
                >
                    Back to top
                </ButtonLink>
            </Row>
        </FrameFooter>
    );
}

export function Landing() {
    return (
        <PageFrame
            header={<Header />}
            footer={<Footer />}
        >
            <Hero repository={repository} />
            <Features />
            <Privacy />
            <FAQ />
        </PageFrame>
    );
}
