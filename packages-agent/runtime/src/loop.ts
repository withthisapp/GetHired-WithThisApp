/**
 * @author GetHired Contributors
 * @package Agent Runtime
 * @namespace Root
 * @description Loop
 */

import { runAgentLoop, type AgentTool, type StreamFn } from "@earendil-works/pi-agent-core";
import type { Model } from "@earendil-works/pi-ai";
import { stream } from "@earendil-works/pi-ai/api/openai-responses";
import { resumeModel, type UsageEvent } from "@get-hired/agent-settings";
import { z } from "zod";
import { AssistantError, type AgentTask } from "./index.ts";

const policy = {
    flow: {
        calls: 7,
        tools: [
            "read_job",
            "search_evidence",
            "inspect_fields",
            "apply_answers",
            "search_memory",
            "inspect_memory",
            "plan_memory",
        ],
        finish: "finish_form",
        tokens: 5000,
    },
    match: { calls: 2, tools: ["inspect_labels"], finish: "review_matches", tokens: 2000 },
    option: { calls: 2, tools: ["compare_skills"], finish: "review_option", tokens: 2000 },
    chat: { calls: 3, tools: ["search_profile", "review_profile"], finish: "reply_to_profile_chat", tokens: 12000 },
    profile: { calls: 3, tools: ["read_bullets"], finish: "ask_profile_questions", tokens: 2000 },
    draft: { calls: 3, tools: ["search_evidence"], finish: "draft_answer", tokens: 4000 },
    fit: { calls: 1, tools: [], finish: "suggest_layout", tokens: 6500 },
    analyze: { calls: 3, tools: ["search_evidence"], finish: "analyze_job", tokens: 12000 },
    explore: {
        calls: 12,
        tools: ["list_directory", "search_files", "read_documents"],
        finish: "propose_profile_change",
        tokens: 12000,
    },
} as const;

const model: Model<"openai-responses"> = {
    id: resumeModel.model,
    name: resumeModel.name,
    provider: "openai",
    api: "openai-responses",
    baseUrl: "https://api.openai.com/v1",
    input: ["text"],
    reasoning: true,
    contextWindow: 128000,
    maxTokens: 12000,
    compat: { supportsStrictMode: true },
    // The operations store prices each request using its reported token counts.
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
};

function tool<T>(
    name: string,
    description: string,
    schema: z.ZodType<T>,
    execute: (args: T) => unknown,
    terminate: boolean,
): AgentTool {
    const parameters = z.toJSONSchema(schema);
    delete parameters.$schema;
    return {
        name,
        label: name,
        description,
        parameters,
        constrainedSampling: { type: "json_schema", strict: "require" },
        async execute(_, input, signal) {
            signal?.throwIfAborted();
            try {
                const result = await execute(schema.parse(input));
                signal?.throwIfAborted();
                return { content: [{ type: "text", text: JSON.stringify(result) }], details: undefined, terminate };
            } catch {
                // Pi returns thrown messages to the model. Never include local paths or parser errors.
                throw new Error("Unavailable or invalid selection. Try another action.");
            }
        },
    };
}

export function loopTool<T>(name: string, description: string, schema: z.ZodType<T>, execute: (args: T) => unknown) {
    return tool(name, description, schema, execute, false);
}

// Only the feature's terminal tool can produce a result. Its arguments stay
// in the main process for domain validation and never become tool feedback.
export async function runLoop<T>(
    task: AgentTask,
    instructions: string,
    input: string,
    actions: AgentTool[],
    result: { schema: z.ZodType<T>; description: string },
): Promise<T> {
    const {
        feature,
        agent,
        signal,
        id: taskId,
        key: apiKey,
        record,
        check,
        beforeRequest,
        rateLimited,
    } = await task.openLoop();
    const { calls, tools: allowed, finish, tokens } = policy[feature];
    if (actions.some((t) => !allowed.some((name) => name === t.name))) {
        throw new AssistantError("Tool not allowed.");
    }
    let final: { value: T } | undefined;
    const tools = [
        ...actions,
        tool(
            finish,
            result.description,
            result.schema,
            (value) => {
                final = { value };
                return { finished: true };
            },
            true,
        ),
    ];
    // With no intermediate tools, finish in a single turn.
    let remaining: number = actions.length ? calls : 1;
    let status: number | undefined;
    const transport: StreamFn = (_, context) => {
        check();
        if (remaining-- <= 0) {
            throw new AssistantError("Request limit reached for this task.");
        }
        const event: UsageEvent = {
            agent,
            feature,
            taskId,
            model: model.id,
            started: Date.now(),
            duration: 0,
            endpoint: "responses",
            status: null,
            outcome: "failed",
        };
        status = undefined;
        let start: number | undefined;
        const response = stream(model, context, {
            apiKey,
            reasoningEffort: resumeModel.reasoning.effort,
            maxTokens: tokens,
            maxRetries: 0,
            signal: AbortSignal.any([signal, AbortSignal.timeout(60000)]),
            toolChoice: remaining ? "required" : { type: "function", name: finish },
            onPayload: (body) => ({ ...(body as object), parallel_tool_calls: false, store: false }),
            fetch: async (url, init) => {
                await beforeRequest?.(init?.signal ?? signal);
                check();
                start = performance.now();
                event.started = Date.now();
                const httpResponse = await fetch(url, { ...init, redirect: "error" });
                status = event.status = httpResponse.status;
                if (status === 429) {
                    rateLimited?.(httpResponse.headers.get("retry-after"));
                }
                return httpResponse;
            },
        });
        void response.result().then((message) => {
            if (start === undefined) {
                return;
            }
            const u = message.usage;
            if (u.totalTokens || u.input || u.output || u.cacheRead || u.cacheWrite) {
                event.tokens = {
                    input: u.input + u.cacheRead + u.cacheWrite,
                    output: u.output,
                    cached: u.cacheRead,
                    written: u.cacheWrite,
                    reasoning: u.reasoning ?? 0,
                };
            }
            const getRequestOutcome = () => {
                if (signal.aborted) {
                    return "cancelled";
                }
                if (message.stopReason === "toolUse") {
                    return "success";
                }
                return "failed";
            };
            event.outcome = getRequestOutcome();
            event.duration = Math.round(performance.now() - start);
            record(event);
        });
        return response;
    };

    const timestamp = Date.now();
    await runAgentLoop(
        [{ role: "user", content: input, timestamp }],
        { messages: [{ role: "system", content: instructions, timestamp }], tools },
        {
            model,
            toolExecution: "sequential",
            convertToLlm: (messages) => messages,
            async beforeToolCall({ assistantMessage }) {
                check();
                if (assistantMessage.content.filter((c) => c.type === "toolCall").length !== 1) {
                    return { block: true, reason: "Choose a single tool." };
                }

                return undefined;
            },
            finishTurn({ message }) {
                check();
                if (status === 401 || status === 403) {
                    throw new AssistantError("Check your OpenAI key and model access in Settings.");
                }
                if (status === 429) {
                    throw new AssistantError("OpenAI usage limit reached. Check your quota or retry later.");
                }
                if (message.stopReason !== "toolUse") {
                    throw new AssistantError("The agent stopped. Check your API key and connection.");
                }
                if (final || remaining <= 0) {
                    return { action: "end" };
                }

                return undefined;
            },
        },
        () => {},
        signal,
        transport,
    );
    check();
    if (!final) {
        throw new AssistantError("The agent did not return a valid result within its request limit.");
    }
    return final.value;
}
