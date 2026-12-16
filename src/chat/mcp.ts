// MCP client side of the chat service: discover tools at startup, call them by name.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

/** OpenAI-style tool definition, as Sarvam's chat completions API expects. */
export interface ModelTool {
  type: "function";
  function: { name: string; description?: string; parameters: Record<string, unknown> };
}

export interface ToolResult { text: string; isError: boolean }

export interface McpTools {
  tools: ModelTool[];
  call(name: string, args: Record<string, unknown>): Promise<ToolResult>;
}

/** Connect, retrying while the MCP server starts (about 30s in total). */
export async function connectMcp(url: string, attempts = 10): Promise<McpTools> {
  let client: Client | undefined;
  for (let i = 1; ; i++) {
    try {
      client = new Client({ name: "ipl-chat", version: "1.0.0" });
      await client.connect(new StreamableHTTPClientTransport(new URL(url)));
      break;
    } catch (err) {
      if (i >= attempts) throw new Error(`Could not reach MCP server at ${url}: ${(err as Error).message}`);
      const delay = Math.min(500 * 2 ** (i - 1), 8000);
      console.warn(`[chat] MCP server not ready (${(err as Error).message}); retry ${i}/${attempts - 1} in ${delay}ms`);
      await new Promise((r) => setTimeout(r, delay));
    }
  }

  // Nothing hardcoded: whatever the server lists is what the model gets.
  const { tools } = await client.listTools();
  const modelTools: ModelTool[] = tools.map((t) => ({
    type: "function",
    function: { name: t.name, description: t.description, parameters: t.inputSchema as Record<string, unknown> },
  }));

  return {
    tools: modelTools,
    async call(name, args) {
      try {
        const r = await client.callTool({ name, arguments: args });
        const text = (r.content as { type: string; text?: string }[])
          .map((c) => (c.type === "text" ? c.text : `[${c.type} content]`))
          .join("\n");
        return { text, isError: Boolean(r.isError) };
      } catch (err) {
        // Validation errors, network failures, server errors: report, don't crash.
        return { text: `Tool ${name} failed: ${(err as Error).message}`, isError: true };
      }
    },
  };
}
