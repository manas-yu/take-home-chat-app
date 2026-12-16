// Connects to the running MCP server like the chat service will: list tools, call some.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const url = process.env.MCP_URL ?? "http://localhost:8000/mcp";
const client = new Client({ name: "check", version: "1.0.0" });
await client.connect(new StreamableHTTPClientTransport(new URL(url)));

const { tools } = await client.listTools();
for (const t of tools) console.log(`- ${t.name}(${Object.keys((t.inputSchema as any).properties ?? {}).join(", ")})`);

const call = async (name: string, args: Record<string, unknown>) => {
  const r = await client.callTool({ name, arguments: args });
  console.log(`\n### ${name} ${JSON.stringify(args)}\n${(r.content as any)[0].text}`);
};
const [, , name, json] = process.argv;
if (name) await call(name, JSON.parse(json ?? "{}"));
await client.close();
