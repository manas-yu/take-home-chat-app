// MCP server: exposes read-only IPL tools over Streamable HTTP at POST /mcp.
import { createServer } from "node:http";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { openDatabase } from "../db/load.ts";
import { TEAM_SORT_KEYS, compareTeams, datasetOverview, pickBatters, playerBattingStats, searchPlayers } from "../tools/cricket.ts";

const db = openDatabase(); // builds data/ipl.sqlite from the zip on first startup

const season = z.number().int().min(2008).max(2026);
const phase = z.enum(["powerplay", "middle", "death"]).describe("powerplay = overs 1-6, middle = 7-15, death = 16-20");
const month = z.number().int().min(1).max(12).describe("Calendar month of the match, 1-12 (IPL runs roughly March-June)");
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

function buildServer(): McpServer {
  const server = new McpServer({ name: "ipl-stats", version: "1.0.0" });

  // Wrap each handler: log the call and its result, return JSON text.
  // Errors become an MCP tool error (isError) the model can read, never a crash.
  const tool = <A>(name: string, fn: (args: A) => unknown) => async (args: A) => {
    const t = Date.now();
    try {
      const text = JSON.stringify(fn(args), null, 2);
      console.log(`[mcp] ${name} ${JSON.stringify(args)} -> ${Date.now() - t}ms\n${text}`);
      return { content: [{ type: "text" as const, text }] };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[mcp] ${name} ${JSON.stringify(args)} FAILED: ${message}`);
      return { isError: true, content: [{ type: "text" as const, text: `Tool ${name} failed: ${message}` }] };
    }
  };

  server.registerTool(
    "dataset_overview",
    {
      description: "What the IPL dataset covers: seasons, teams, phase definitions, and what is NOT in the data. Call this when unsure whether a question can be answered.",
      inputSchema: {},
      annotations: READ_ONLY,
    },
    tool("dataset_overview", () => datasetOverview(db)),
  );

  server.registerTool(
    "search_players",
    {
      description: "Find a player's scorecard name (e.g. 'Virat Kohli' -> 'V Kohli'), with balls faced and seasons played.",
      inputSchema: { name: z.string().min(2) },
      annotations: READ_ONLY,
    },
    tool("search_players", ({ name }: { name: string }) => searchPlayers(db, name)),
  );

  server.registerTool(
    "player_batting_stats",
    {
      description: "A batter's runs, balls faced, strike rate, average, high score, 50s/100s, 4s/6s. Optionally filter by season, phase of the innings, or month.",
      inputSchema: { player: z.string().describe("Player name; scorecard form like 'V Kohli' works best"), season: season.optional(), phase: phase.optional(), month: month.optional() },
      annotations: READ_ONLY,
    },
    tool("player_batting_stats", ({ player, ...f }: { player: string; season?: number; phase?: "powerplay" | "middle" | "death"; month?: number }) => playerBattingStats(db, player, f)),
  );

  server.registerTool(
    "pick_batters",
    {
      description: "Recommend batters for a season (e.g. a fantasy pick): keep batters with at least min_balls balls faced, rank by strike rate, and take the top `count` with at most `max_per_team` from any one team. Returns the picks and who was skipped because of the team limit.",
      inputSchema: {
        season,
        phase: phase.optional(),
        month: month.optional(),
        count: z.number().int().min(1).max(11).default(5),
        max_per_team: z.number().int().min(1).max(11).default(1),
        min_balls: z.number().int().min(1).default(60).describe("Minimum balls faced in the filtered period"),
      },
      annotations: READ_ONLY,
    },
    tool("pick_batters", (args: Parameters<typeof pickBatters>[1]) => pickBatters(db, args)),
  );

  server.registerTool(
    "compare_teams",
    {
      description: "Compare all teams in a season: played, won, lost, win %, batting run rate and bowling economy (optionally for one phase of the innings), sorted by the chosen metric. Economy sorts lowest first; the others highest first.",
      inputSchema: {
        season,
        phase: phase.optional(),
        sort_by: z.enum(TEAM_SORT_KEYS).default("win_pct").describe("Metric to rank teams by"),
      },
      annotations: READ_ONLY,
    },
    tool("compare_teams", ({ season, phase, sort_by }: { season: number; phase?: "powerplay" | "middle" | "death"; sort_by: (typeof TEAM_SORT_KEYS)[number] }) => compareTeams(db, season, phase, sort_by)),
  );

  return server;
}

const PORT = Number(process.env.MCP_PORT ?? 8000);

createServer(async (req, res) => {
  if (req.url === "/health") { res.writeHead(200).end("ok"); return; }
  if (req.url !== "/mcp" || req.method !== "POST") { res.writeHead(405).end(); return; }
  try {
    let body = "";
    for await (const chunk of req) body += chunk;
    // Stateless: a fresh server + transport per request (no sessions to track).
    const server = buildServer();
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => { transport.close(); server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req, res, JSON.parse(body));
  } catch (err) {
    // Bad JSON or a transport failure: answer with a JSON-RPC error, keep serving.
    console.error("[mcp] request failed:", err);
    if (!res.headersSent) {
      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32700, message: "Invalid request" }, id: null }));
    }
  }
}).listen(PORT, () => console.log(`[mcp] ipl-stats listening on http://localhost:${PORT}/mcp`));
