// Tool loop and retry behaviour with a fake model and fake MCP tools (no credits).
import { test } from "node:test";
import assert from "node:assert/strict";
import { runAgent, type ModelFn } from "../src/chat/agent.ts";
import type { McpTools } from "../src/chat/mcp.ts";
import { withRetry } from "../src/chat/retry.ts";

const fakeMcp = (calls: string[]): McpTools => ({
  tools: [{ type: "function", function: { name: "lookup", parameters: { type: "object", properties: {} } } }],
  async call(name, args) {
    calls.push(`${name}:${JSON.stringify(args)}`);
    return { text: `{"ok":true}`, isError: false };
  },
});
const toolCall = (name: string, args: string, id = "c1") =>
  ({ message: { content: null, tool_calls: [{ id, type: "function" as const, function: { name, arguments: args } }] } });
const silent = () => {};
const history = [{ role: "user" as const, content: "q" }];

test("model answers after one tool call; the tool result is sent back to it", async () => {
  const calls: string[] = [];
  const seen: string[] = [];
  let n = 0;
  const model: ModelFn = async ({ messages }) => {
    n++;
    if (n === 1) return toolCall("lookup", '{"season":2024}');
    seen.push(...messages.filter((m) => m.role === "tool").map((m) => (m as { content: string }).content));
    return { message: { content: "answer" } };
  };
  const r = await runAgent({ model, mcp: fakeMcp(calls), history, log: silent });
  assert.equal(r.answer, "answer");
  assert.deepEqual(calls, ['lookup:{"season":2024}']);
  assert.deepEqual(seen, ['{"ok":true}']);
  assert.equal(r.rounds, 1);
  assert.equal(r.hit_round_limit, false);
});

test("stops after 5 tool rounds, then forces a final answer with tools off", async () => {
  const calls: string[] = [];
  const choices: (string | undefined)[] = [];
  const model: ModelFn = async ({ tool_choice }) => {
    choices.push(tool_choice);
    return tool_choice === "none" ? { message: { content: "best effort" } } : toolCall("lookup", "{}");
  };
  const r = await runAgent({ model, mcp: fakeMcp(calls), history, log: silent });
  assert.equal(calls.length, 5);
  assert.deepEqual(choices, ["auto", "auto", "auto", "auto", "auto", "none"]);
  assert.equal(r.hit_round_limit, true);
  assert.equal(r.answer, "best effort");
});

test("unknown tool and bad JSON arguments go back to the model as errors, no crash", async () => {
  const calls: string[] = [];
  let n = 0;
  const model: ModelFn = async () => {
    n++;
    if (n === 1) return toolCall("drop_tables", "{}");
    if (n === 2) return toolCall("lookup", "{not json");
    return { message: { content: "done" } };
  };
  const r = await runAgent({ model, mcp: fakeMcp(calls), history, log: silent });
  assert.equal(calls.length, 0);
  assert.deepEqual(r.tool_calls.map((c) => c.is_error), [true, true]);
  assert.match(r.tool_calls[0].result, /Unknown tool 'drop_tables'/);
  assert.equal(r.answer, "done");
});

const httpError = (statusCode: number) => Object.assign(new Error(`HTTP ${statusCode}`), { statusCode });
const noSleep = async () => {};

test("retry: 429 and 503 are retried with growing backoff, then succeed", async () => {
  const delays: number[] = [];
  let n = 0;
  const r = await withRetry(
    async () => { n++; if (n === 1) throw httpError(429); if (n === 2) throw httpError(503); return "ok"; },
    { baseDelayMs: 100, sleep: async (ms) => { delays.push(ms); } },
  );
  assert.equal(r, "ok");
  assert.equal(n, 3);
  assert.ok(delays[0] >= 100 && delays[0] <= 120 && delays[1] >= 200 && delays[1] <= 240, `delays ${delays}`);
});

test("retry: 400 is not retried; persistent 500 gives up after 3 retries", async () => {
  let n = 0;
  await assert.rejects(withRetry(async () => { n++; throw httpError(400); }, { sleep: noSleep }));
  assert.equal(n, 1);
  n = 0;
  await assert.rejects(withRetry(async () => { n++; throw httpError(500); }, { sleep: noSleep }));
  assert.equal(n, 4);
});
