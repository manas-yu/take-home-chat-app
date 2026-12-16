// The tool loop: model picks a tool -> call it through MCP -> send the result
// back -> repeat, for at most MAX_TOOL_ROUNDS rounds.
import type { McpTools, ModelTool } from "./mcp.ts";

export const MAX_TOOL_ROUNDS = 5;

export const SYSTEM_PROMPT = `You are an IPL stats assistant for a fantasy-cricket player who would otherwise dig through spreadsheets.
Data: ball-by-ball IPL data, seasons 2008-2026, available only through your tools.

Rules:
- Answer only from tool results. Never use your own memory of cricket stats.
- Player names are scorecard names (e.g. "V Kohli"). Use search_players when unsure of a name.
- If a question might not be covered (auction prices, salaries, injuries, player roles, the future...), call dataset_overview, then say plainly that the data can't answer it and what it does cover. Do not guess.
- For picks or recommendations, use the tool that applies the rule and state the rule you applied, including anyone left out and why.
- Start every stats answer with a one-line scope: the season(s) and every filter you passed to the tools (phase with its overs, month, minimum balls, per-team limit, sort order). Example: "Scope: IPL 2024 · powerplay (overs 1-6) · min 60 balls faced · max 1 per team". If no season was given, say "all seasons (2008-2026)".
- Keep the numbers exactly as the tools return them. Be brief; use a small table for lists.`;

export interface ToolCall { id: string; type: "function"; function: { name: string; arguments: string } }
export interface AssistantMessage { content?: string | null; tool_calls?: ToolCall[] }
export interface Usage { prompt_tokens: number; completion_tokens: number; total_tokens: number }
export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content?: string; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

/** One model call. Injected so tests can use a fake model with no credits. */
export type ModelFn = (req: {
  messages: ChatMessage[];
  tools: ModelTool[];
  tool_choice?: "auto" | "none";
}) => Promise<{ message: AssistantMessage; usage?: Usage }>;

export interface ToolCallRecord {
  round: number;
  name: string;
  arguments: unknown;
  result: string;
  is_error: boolean;
  ms: number;
}

export interface AgentResult {
  answer: string;
  tool_calls: ToolCallRecord[];
  rounds: number;
  hit_round_limit: boolean;
  usage: Usage;
}

export async function runAgent(opts: {
  model: ModelFn;
  mcp: McpTools;
  history: { role: "user" | "assistant"; content: string }[];
  maxRounds?: number;
  log?: (line: string) => void;
}): Promise<AgentResult> {
  const { model, mcp, history, maxRounds = MAX_TOOL_ROUNDS, log = console.log } = opts;
  const messages: ChatMessage[] = [{ role: "system", content: SYSTEM_PROMPT }, ...history];
  const known = new Set(mcp.tools.map((t) => t.function.name));
  const records: ToolCallRecord[] = [];
  const usage: Usage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };

  const ask = async (tool_choice: "auto" | "none", label: string) => {
    const r = await model({ messages, tools: mcp.tools, tool_choice });
    if (r.usage) {
      usage.prompt_tokens += r.usage.prompt_tokens;
      usage.completion_tokens += r.usage.completion_tokens;
      usage.total_tokens += r.usage.total_tokens;
      log(`[chat] model ${label}: ${r.usage.prompt_tokens} in / ${r.usage.completion_tokens} out tokens`);
    }
    return r.message;
  };

  for (let round = 1; round <= maxRounds; round++) {
    const msg = await ask("auto", `call ${round}`);
    if (!msg.tool_calls?.length) {
      return { answer: msg.content ?? "", tool_calls: records, rounds: round - 1, hit_round_limit: false, usage };
    }

    messages.push({ role: "assistant", content: msg.content ?? "", tool_calls: msg.tool_calls });
    for (const call of msg.tool_calls) {
      const name = call.function.name;
      const t = Date.now();
      let args: Record<string, unknown> = {};
      let result: { text: string; isError: boolean };
      try {
        args = call.function.arguments ? JSON.parse(call.function.arguments) : {};
        result = known.has(name)
          ? await mcp.call(name, args)
          : { text: `Unknown tool '${name}'. Available: ${[...known].join(", ")}`, isError: true };
      } catch (err) {
        result = { text: `Could not run ${name}: ${(err as Error).message}`, isError: true };
      }
      const ms = Date.now() - t;
      records.push({ round, name, arguments: args, result: result.text, is_error: result.isError, ms });
      log(`[chat] round ${round}/${maxRounds} tool ${name} args=${JSON.stringify(args)} ${ms}ms ${result.isError ? "ERROR" : "ok"}\n${result.text}`);
      messages.push({ role: "tool", tool_call_id: call.id, content: result.text });
    }
  }

  // Round limit reached: one last call with tools disabled, so we always answer.
  log(`[chat] reached ${maxRounds} tool rounds; asking for a final answer without tools`);
  messages.push({
    role: "user",
    content: "Tool-call limit reached. Answer now using only the tool results above, and say if anything is missing.",
  });
  const final = await ask("none", "final");
  return { answer: final.content ?? "", tool_calls: records, rounds: maxRounds, hit_round_limit: true, usage };
}
