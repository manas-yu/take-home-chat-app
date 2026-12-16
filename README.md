# IPL Stats Chat

Ask questions about IPL cricket in plain English and get answers computed from ball-by-ball data, instead of building a pivot table.

**Who it's for:** a fantasy-cricket player or cricket analyst who would otherwise download a spreadsheet of deliveries and filter it by hand: "how did X bat in season Y?", "which team bowled best at the death?", "pick me 5 powerplay batters, one per team".

```
Browser (public/index.html)
   │  POST /api/chat
   ▼
Chat service  (src/chat, :3000) ──► Sarvam: DeepSeek V4.1 Flash (tool calling)
   │  MCP over HTTP: tools/list at startup, tools/call per model request
   ▼
MCP server    (src/mcp, :8000)  ──► SQLite (read-only), built from the zip on first start
```

- **Dataset:** [Cricsheet](https://cricsheet.org) IPL ball-by-ball data, 2008–2026: 1,243 matches, 295,732 deliveries. The repo holds only the 6.6 MB zip (`data/raw/ipl_male_csv2.zip`); the database is built from it automatically on first start (about 4 s).
- **Model:** `deepseekv4.1-flash-1017` on Sarvam, `reasoning_effort: "low"`.
- **MCP tools (read-only):** `dataset_overview`, `search_players`, `player_batting_stats`, `pick_batters`, `compare_teams`. The chat service discovers them from the MCP server at startup; none are hardcoded in it.

## Run it

You need Docker (with Compose) and a Sarvam API key.

```bash
cp .env.example .env        # then put your key in SARVAM_API_KEY=
docker compose up --build
```

Open **http://localhost:3000**. The MCP server is also exposed at http://localhost:8000/mcp.

Click the status pill in the header ("… · 5 MCP tools") to see the tools and their inputs. Under each answer, "tool calls" shows every call the model made, its arguments and the full result. Both containers log every tool call with its arguments, timing and full result:

```bash
docker compose logs -f chat mcp
```

<details>
<summary>Without Docker (Node 22.5+)</summary>

```bash
npm ci
npm run mcp     # terminal 1: MCP server on :8000 (builds data/ipl.sqlite on first run)
npm run chat    # terminal 2: chat service on :3000 (reads .env)
```
</details>

## Run the test

```bash
npm ci && npm test
```

The tests use no model credits. There are 23 of them, and they include:

- **The rule on a small known input** (`test/tools.test.ts`). Six made-up batters across four teams:

  | Batter | Team | Runs / balls | SR |
  |---|---|---|---|
  | A1 | Alpha | 200 / 100 | 200 |
  | A2 | Alpha | 190 / 100 | 190 |
  | B1 | Beta | 180 / 100 | 180 |
  | B2 | Beta | 90 / 50 | 180 |
  | C1 | Gamma | 150 / 100 | 150 |
  | D1 | Delta | 120 / 100 | 120 |

  Picking 4 with at most 1 per team must give A1, B1, C1, D1 and report A2 and B2 as skipped because of the team limit. With at most 2 per team it must give A1, A2, B1, B2.
- **Tool answers against known data**: the three example questions below run against the real database and must return the exact numbers.
- **Data loading**: building from the zip gives 1,243 matches and 295,732 deliveries, old team names are mapped to current ones, and the season champions match the real list.
- **The chat loop with a fake model**: the 5-round tool limit, unknown tools and bad arguments returned to the model as errors, and retries on Sarvam 429/5xx with backoff.

## Example questions

### 1. Lookup: "How many runs did Virat Kohli score in IPL 2016, and at what strike rate?"

The model calls `player_batting_stats({"player":"V Kohli","season":2016})` (after `search_players` if it needs to resolve the name).

**Expected:** 973 runs off 640 balls, strike rate **152.03**, average 81.08, 4 hundreds, 83 fours, 38 sixes.

### 2. Rule / recommendation: "Pick 5 powerplay batters from IPL 2024 for my fantasy team: at most 1 from any team, at least 60 balls faced, ranked by strike rate."

The model calls `pick_batters({"season":2024,"phase":"powerplay","count":5,"max_per_team":1,"min_balls":60})`.

**Expected** (30 batters qualify):

| # | Batter | Team | Runs / balls | SR |
|---|---|---|---|---|
| 1 | J Fraser-McGurk | Delhi Capitals | 266 / 106 | 250.94 |
| 2 | TM Head | Sunrisers Hyderabad | 402 / 193 | 208.29 |
| 3 | PD Salt | Kolkata Knight Riders | 296 / 160 | 185.00 |
| 4 | Ishan Kishan | Mumbai Indians | 239 / 148 | 161.49 |
| 5 | V Kohli | Royal Challengers Bengaluru | 373 / 231 | 161.47 |

**Skipped because of the team limit:** Abhishek Sharma (SRH, SR 202.96) and SP Narine (KKR, 170.30), whose teams already had a pick. Without the limit, both would be in the top 5.

### 3. Not in the data: "How much did RCB pay for Virat Kohli in the 2025 auction?"

The model calls `dataset_overview`, which lists what the data doesn't contain.

**Expected:** the app says it can't answer, because the dataset has no auction prices, salaries or contracts, and says what it can answer instead (batting stats, team results and run rates by season, phase and month).

### Checking an answer yourself

Every answer starts with a **Scope** line (season, phase, month, minimum balls, team limit), and the tool-calls panel shows the exact arguments. To check a number independently of the app, query the raw CSV or the database:

```bash
unzip -o data/raw/ipl_male_csv2.zip -d data/raw/ipl_csv2
# the raw CSV, with an independent Python script (standard library only, no app code)
python3 -I scripts/reference_answers.py batting --player "V Kohli" --season 2016               # Q1
python3 -I scripts/reference_answers.py pick --season 2024 --phase powerplay --max-per-team 1  # Q2
python3 -I scripts/reference_answers.py batting --player "V Kohli" --season 2024 --month 4     # a changed detail

# the built database, using Node's built-in SQLite (no sqlite3 CLI needed)
node --disable-warning=ExperimentalWarning -e '
const db = new (require("node:sqlite").DatabaseSync)("data/ipl.sqlite", { readOnly: true });
console.log(db.prepare(`SELECT SUM(runs_off_bat) runs, SUM(wides = 0) balls FROM deliveries
  WHERE striker = ? AND season = ? AND is_super_over = 0`).get("V Kohli", 2016));'
```

`batting` takes `--player`, `--season` (omit for all seasons), `--phase`, `--month`; `pick` also takes `--count`, `--max-per-team`, `--min-balls`. Player names use Cricsheet's spelling (`V Kohli`, `TM Head`), as shown in the tool-calls panel.

You can also call a tool directly, without the model: `npm run mcp:check -- player_batting_stats '{"player":"V Kohli","season":2016}'`.

## Data notes

- **Season** is the year of the match date (Cricsheet labels some seasons "2007/08", "2009/10" or "2020/21").
- **Renamed teams use their current name**: Delhi Daredevils → Delhi Capitals, Kings XI Punjab → Punjab Kings, Royal Challengers Bangalore → Royal Challengers Bengaluru. Deccan Chargers and Gujarat Lions are kept as separate teams.
- **Venue names** are cleaned up and renamed grounds merged (e.g. Feroz Shah Kotla → Arun Jaitley Stadium), so 60 names become 37.
- **Phases**: powerplay = overs 1–6, middle = 7–15, death = 16–20. Super overs are excluded from all stats.
- **Batting**: balls faced exclude wides, and a dismissal excludes "retired hurt".
- Matches abandoned without a ball bowled are not in Cricsheet, so "played" counts can be lower than the official points table.

## Repo layout

| Path | What |
|---|---|
| `src/db/` | Loads the zip into SQLite and normalizes seasons, teams and venues |
| `src/tools/cricket.ts` | Tool logic (plain SQL), used by the MCP server and the tests |
| `src/mcp/server.ts` | MCP server: 5 read-only tools with validated inputs; logs every call |
| `src/chat/` | Chat service: MCP discovery, model → tool → model loop (max 5 rounds), Sarvam retries |
| `public/index.html` | The web client (one file, no build step) |
| `test/` | `node:test` tests (no model credits) |
| `scripts/` | Sarvam smoke tests, an MCP client for calling tools by hand, the independent Python check |
| `docs/design-decisions.md` | One-page design note |
| `docs/agent-transcript.md` | Log of the coding-agent session: each step with what was asked, done and checked |
| `docs/claude-code-session-export.txt` | Full Claude Code session export (`/export`), email and home paths redacted |

## Data license

IPL match data from [Cricsheet](https://cricsheet.org), made available under the [Open Data Commons Attribution License (ODC-By 1.0)](https://opendatacommons.org/licenses/by/1-0/). The original license file is inside the zip.
