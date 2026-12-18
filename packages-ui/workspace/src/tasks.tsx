/**
 * @author GetHired Contributors
 * @package UI Workspace
 * @namespace Root
 * @description Tasks
 */

import type { BrowserAPI, TaskState } from "@get-hired/browser-core";
import { SudoButton } from "@sudoui-react/button/styled";
import { ListChecks, Pause, Play } from "lucide-react";
import "@get-hired/ui-settings/styles.css";
import "./tasks.css";

export default function Tasks({ tasks, browser }: { tasks: TaskState; browser: Pick<BrowserAPI, "task"> }) {
    const running = tasks.items.filter((t) => t.status === "running").length;
    const queued = tasks.items.filter((t) => t.status === "queued").length;
    const Icon = tasks.paused ? Play : Pause;
    const getQueueTitle = () => {
        if (tasks.paused) {
            return "Queue paused";
        }
        if (running || queued) {
            return "In progress";
        }
        return "Queue idle";
    };
    return (
        <article className="gh-settings gh-tasks">
            <h1>Background tasks</h1>
            <p>Job preparation continues when you switch tabs. Form edits stay on the active page.</p>
            <section>
                <header>
                    <ListChecks size={20} />
                    <div>
                        <h2>{getQueueTitle()}</h2>
                        <p role="status">
                            {running} of {tasks.limit} running · {queued} queued
                        </p>
                    </div>
                    <SudoButton
                        type="button"
                        size="small"
                        variant="outline"
                        onClick={() => void browser.task({ action: tasks.paused ? "resume" : "pause" })}
                    >
                        <Icon size={14} />
                        {tasks.paused ? "Resume queue" : "Pause queue"}
                    </SudoButton>
                </header>
                {tasks.paused && <p role="status">Running tasks can finish. New tasks will wait.</p>}
                {tasks.blockedUntil > Date.now() && (
                    <p role="status">
                        OpenAI rate limit. Requests can continue after{" "}
                        {new Date(tasks.blockedUntil).toLocaleTimeString()}.
                    </p>
                )}
                {!tasks.items.length && (
                    <p>Open a job posting or start an assistant request to see its progress here.</p>
                )}
                <ul>
                    {tasks.items.map((item) => {
                        const live = item.status === "running" || item.status === "queued";
                        const retry =
                            item.jobId &&
                            !live &&
                            item.status !== "completed" &&
                            !tasks.items.some(
                                (t) => t.jobId === item.jobId && ["running", "queued", "completed"].includes(t.status),
                            );
                        return (
                            <li key={item.id}>
                                <div>
                                    <strong>{item.label}</strong>
                                    <p>
                                        <b data-status={item.status}>{item.status}</b> · {item.requests} API{" "}
                                        {item.requests === 1 ? "request" : "requests"}
                                    </p>
                                    {item.message && <p>{item.message}</p>}
                                    {!item.jobId && !live && item.status !== "completed" && (
                                        <p>Start again from the original screen to review the input.</p>
                                    )}
                                </div>
                                {(live || retry) && (
                                    <button
                                        type="button"
                                        className="ga-link"
                                        onClick={() =>
                                            void browser.task({ action: live ? "cancel" : "retry", id: item.id })
                                        }
                                    >
                                        {live ? "Cancel" : "Retry"}
                                    </button>
                                )}
                            </li>
                        );
                    })}
                </ul>
            </section>
            <p>
                Retrying a job uses the current profile and may incur new API charges. Change concurrency in Settings.
            </p>
        </article>
    );
}
