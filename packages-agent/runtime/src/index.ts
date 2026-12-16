/**
 * @author GetHired Contributers
 * @package Agent Runtime
 * @namespace Root
 * @description Index
 */

import { resumeModel, type Feature, type UsageEvent } from "@get-hired/agent-settings";
import { z } from "zod";

export class AssistantError extends Error {}

interface TaskContext {
    signal: AbortSignal;
    check?: () => void;
}

export interface ModelClient extends TaskContext {
    key: string | (() => Promise<string | undefined>);
    record: (event: UsageEvent) => void;
}

const count = z.int().nonnegative();
const metering = z.object({
    input_tokens: count, output_tokens: count,
    input_tokens_details: z.object({ cached_tokens: count.optional(), cache_write_tokens: count.optional() }).nullish(),
    output_tokens_details: z.object({ reasoning_tokens: count.optional() }).nullish(),
}).transform(u => ({
    input: u.input_tokens, output: u.output_tokens,
    cached: u.input_tokens_details?.cached_tokens ?? 0, written: u.input_tokens_details?.cache_write_tokens ?? 0,
    reasoning: u.output_tokens_details?.reasoning_tokens ?? 0,
})).refine(t => t.cached + t.written <= t.input && t.reasoning <= t.output);

const policies = {
    profile: { agent: "profile", calls: 1, tools: ["inspect_profile", "ask_profile_questions"] },
    scan: { agent: "application", calls: 0, tools: ["inspect_fields"] },
    job: { agent: "application", calls: 0, tools: ["read_job"] },
    fill: { agent: "application", calls: 0, tools: ["inspect_fields", "fill_field"] },
    match: { agent: "application", calls: 1, tools: ["classify_fields"] },
    option: { agent: "application", calls: 1, tools: ["confirmed_skills", "select_option"] },
    analyze: { agent: "resume", calls: 2, tools: ["find_evidence", "rank_evidence", "analyze_job", "generate_resume"] },
    draft: { agent: "resume", calls: 2, tools: ["find_evidence", "rank_evidence", "draft_answer"] },
    import: { agent: "discovery", calls: 1, tools: ["propose_profile_change"] },
    explore: { agent: "discovery", calls: 3, tools: ["explore_documents", "read_documents", "propose_profile_change"] },
} as const;

const probability = z.number().min(0).max(1);
const decisions = z.object({ answers: z.array(z.discriminatedUnion("type", [
    z.object({ type: z.literal("choice"), name: z.string(), choice: z.string(), confidence: probability }),
    z.object({ type: z.literal("predicate"), name: z.string(), probability }),
    z.object({ type: z.literal("refusal"), name: z.string() }),
])) });
type Question = { name: string; instructions: string } & (
    | { type: "choice"; choices: { value: string; description?: string }[] }
    | { type: "predicate" }
);

function parametersFor(schema: z.ZodType) {
    const parameters = z.toJSONSchema(schema);
    delete parameters.$schema;
    return parameters;
}

type Body = { model: string; [key: string]: unknown };

async function request<T>({ key, signal, record }: Pick<ModelClient, "signal" | "record"> & { key: string },
    taskId: string, feature: Feature, endpoint: UsageEvent["endpoint"], parse: (data: unknown) => T, body: Body) {
    signal.throwIfAborted();
    const event: UsageEvent = {
        taskId, agent: policies[feature].agent, started: Date.now(), duration: 0, model: body.model, endpoint, feature, outcome: "failed", status: null,
    };
    const start = performance.now();
    try {
        const res = await fetch("https://api.openai.com/v1/" + endpoint, {
            method: "POST", redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(60000)]),
            headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
            body: JSON.stringify(body),
        });
        event.status = res.status;
        const data = await res.json().catch(() => null);
        event.tokens = metering.safeParse(data?.usage).data;
        if (res.status === 401 || res.status === 403) throw new AssistantError("Check your OpenAI key and model access in Settings.");
        if (res.status === 429) throw new AssistantError("OpenAI usage limit reached. Check your quota or retry later.");
        if (!res.ok) throw new AssistantError("OpenAI request failed (" + res.status + "). Please retry.");
        signal.throwIfAborted();
        const result = parse(data);
        event.outcome = "success";
        return result;
    } catch (error) {
        if (signal.aborted) event.outcome = "cancelled";
        if (event.status !== null) throw error;
        throw new AssistantError("The request was interrupted or timed out. Check your connection and retry.");
    } finally {
        event.duration = Math.round(performance.now() - start);
        record(event);
    }
}

// Local operations are never advertised as model tools. A grant is consumed
// before execution, including when a page operation fails or a request times out.
function scope(client: TaskContext, action: keyof typeof policies) {
    const signal = AbortSignal.any([client.signal, AbortSignal.timeout(120000)]);
    const available = new Set<string>(policies[action].tools);
    function check() {
        signal.throwIfAborted();
        client.check?.();
    }
    function claim(name: string) {
        check();
        if (!available.delete(name)) throw new AssistantError("Tool not allowed for this task.");
    }
    async function local<T>(name: "inspect_profile" | "inspect_fields" | "read_job" | "fill_field" | "confirmed_skills" | "find_evidence" | "generate_resume",
        execute: () => T | Promise<T>) {
        claim(name);
        const result = await execute();
        check();
        return result;
    }
    return { signal, check, claim, local };
}

// The page agent has no model transport, even on the explicit write path.
export function startPageTask(client: TaskContext, action: "scan" | "job" | "fill") {
    const { local } = scope(client, action);
    return { local };
}

// One task covers all model calls for a single user action, including ranking.
export function startTask(client: ModelClient, feature: Feature) {
    const id = crypto.randomUUID();
    const { signal, check, claim, local } = scope(client, feature);
    let calls = 0;
    let key: string | undefined;
    async function post<T>(endpoint: UsageEvent["endpoint"], parse: (data: unknown) => T, body: Body) {
        if (++calls > policies[feature].calls) throw new AssistantError("Request limit reached for this task.");
        key ??= typeof client.key === "string" ? client.key : await client.key();
        if (!key) throw new AssistantError("Save or unlock your OpenAI API key in Settings first.");
        check();
        const result = await request({ key, signal, record: client.record }, id, feature, endpoint, parse, body);
        check();
        return result;
    }

    function decide(name: "classify_fields" | "select_option" | "rank_evidence", input: string, questions: Question[]) {
        claim(name);
        return post("decisions", data => decisions.parse(data), { model: "gpt-6-luna", input, questions });
    }

    async function generate<T>(name: "draft_answer" | "analyze_job", instructions: string, input: string, schema: z.ZodType<T>) {
        claim(name);
        const response = z.object({
            status: z.literal("completed"),
            output: z.array(z.object({ type: z.string(), content: z.array(z.object({
                type: z.string(), text: z.string().optional(),
            })).optional() })),
        });
        return post("responses", data => {
            const messages = response.parse(data).output.filter(item => item.type !== "reasoning");
            const parts = messages[0]?.content;
            if (messages.length !== 1 || messages[0].type !== "message" || parts?.length !== 1 ||
                parts[0].type !== "output_text" || !parts[0].text) {
                throw new AssistantError("The model returned an incomplete or unsupported result. Please retry.");
            }
            return schema.parse(JSON.parse(parts[0].text));
        }, {
            model: resumeModel.model, reasoning: resumeModel.reasoning, store: false, instructions, input,
            text: { format: { type: "json_schema", name, strict: true, schema: parametersFor(schema) } },
        });
    }

    // Only the locally registered callback runs, after matching the exact requested tool and schema.
    async function invoke<T, R>(instructions: string, input: string, tool: {
        name: "ask_profile_questions" | "explore_documents" | "read_documents" | "propose_profile_change"; description: string; schema: z.ZodType<T>; execute: (args: T) => R;
    }) {
        claim(tool.name);
        const parameters = parametersFor(tool.schema);
        const response = z.object({
            status: z.literal("completed"),
            output: z.array(z.object({ type: z.string(), name: z.string().optional(), arguments: z.string().optional() })),
        });
        const args = await post("responses", data => {
            const actions = response.parse(data).output.filter(item => item.type !== "reasoning");
            const call = actions[0];
            if (actions.length !== 1 || call.type !== "function_call" || call.name !== tool.name || !call.arguments) {
                throw new AssistantError("The model returned an unexpected action. Try again.");
            }
            return tool.schema.parse(JSON.parse(call.arguments));
        }, {
            model: resumeModel.model, reasoning: resumeModel.reasoning, store: false, instructions, input,
            max_output_tokens: tool.name === "propose_profile_change" ? 12000 : 2000, parallel_tool_calls: false,
            tools: [{ type: "function", name: tool.name, description: tool.description, strict: true, parameters }],
            tool_choice: { type: "function", name: tool.name },
        });
        return tool.execute(args);
    }
    return { id, local, decide, generate, invoke };
}

export type AgentTask = ReturnType<typeof startTask>;
