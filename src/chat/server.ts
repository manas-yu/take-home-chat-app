// Chat service: serves the web client and POST /api/chat, backed by Sarvam
// (DeepSeek V4.1 Flash) and the MCP server's tools.
import { createServer, type ServerResponse } from "node:http";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { SarvamAIClient } from "sarvamai";
import { connectMcp } from "./mcp.ts";
import { runAgent, type ModelFn } from "./agent.ts";
import { withRetry } from "./retry.ts";

const apiKey = process.env.SARVAM_API_KEY;
if (!apiKey) {
  console.error("[chat] SARVAM_API_KEY is not set. Copy .env.example to .env and add your key.");
  process.exit(1);
}
const MODEL = process.env.SARVAM_MODEL ?? "deepseekv4.1-flash-1017";
const MCP_URL = process.env.MCP_URL ?? "http://localhost:8000/mcp";
const PORT = Number(process.env.PORT ?? 3000);

// SDK retries are off; withRetry handles 429/5xx so every retry is logged.
const sarvam = new SarvamAIClient({ apiSubscriptionKey: apiKey, maxRetries: 0, timeoutInSeconds: 120 });

const model: ModelFn = async ({ messages, tools, tool_choice }) => {
  const r = await withRetry(
    () =>
      sarvam.chat.completionsV2({
        model: MODEL,
        reasoning_effort: "low",
        max_tokens: 4000,
        messages: messages as never,
        tools: tools as never,
        tool_choice,
      }),
    { label: "sarvam chat", retries: 3 },
  );
  const choice = r.choices[0];
  return { message: choice.message as never, usage: r.usage as never };
};

const mcp = await connectMcp(MCP_URL);
console.log(`[chat] discovered ${mcp.tools.length} tools from ${MCP_URL}: ${mcp.tools.map((t) => t.function.name).join(", ")}`);

const page = readFileSync(resolve(import.meta.dirname, "../../public/index.html"));
const json = (res: ServerResponse, status: number, body: unknown) =>
  res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));

createServer(async (req, res) => {
  try {
    if (req.method === "GET" && (req.url === "/" || req.url === "/index.html")) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(page);
    } else if (req.method === "GET" && req.url === "/health") {
      res.writeHead(200).end("ok");
    } else if (req.method === "GET" && req.url === "/api/tools") {
      json(res, 200, { model: MODEL, tools: mcp.tools.map((t) => t.function) });
    } else if (req.method === "POST" && req.url === "/api/chat") {
      let body = "";
      for await (const chunk of req) body += chunk;
      const { messages } = JSON.parse(body) as { messages?: { role: string; content: string }[] };
      const history = (messages ?? [])
        .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
        .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));
      if (!history.length || history[history.length - 1].role !== "user") {
        return json(res, 400, { error: "messages must end with a user message" });
      }
      const id = randomUUID().slice(0, 8);
      console.log(`\n[chat ${id}] Q: ${history[history.length - 1].content}`);
      const t = Date.now();
      const result = await runAgent({ model, mcp, history, log: (l) => console.log(l.replace("[chat]", `[chat ${id}]`)) });
      console.log(`[chat ${id}] A (${Date.now() - t}ms, ${result.tool_calls.length} tool calls, ${result.usage.total_tokens} tokens): ${result.answer}`);
      json(res, 200, result);
    } else {
      json(res, 404, { error: "not found" });
    }
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode;
    console.error("[chat] request failed:", status ?? "", (err as Error).message);
    if (!res.headersSent) json(res, 502, { error: `The model or tool service failed${status ? ` (HTTP ${status})` : ""}. Please try again.` });
  }
}).listen(PORT, () => console.log(`[chat] open http://localhost:${PORT}`));
