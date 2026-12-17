# Coding-agent transcript

Assignment requirement #2: "share a transcript export ... We're interested in what you asked and how you checked the result."

- **Agent:** Claude Code (model: Claude Opus 5.5)
- **Raw session log:** Claude Code keeps the full session at `~/.claude/projects/-home-manas/<session-id>.jsonl`. Run `/export` in Claude Code before submitting to get a readable copy, and remove credentials (`SARVAM_API_KEY`) and unrelated personal information first.
- This file is a running, human-readable log: each entry records what was asked, what the agent did, and how the result was checked.

---

## Session 1 — 2026-12-16

### 1. Understand the assignment
**Asked:** "I have this assignment to work on. Firstly I want to understand the project and the requirements of this assignment." (PDF: `Engineering take home assignment.pdf`)

**Agent did:** Read the 2-page PDF and summarised it:
- Architecture: client → chat service → DeepSeek V4.1 Flash (Sarvam Token Factory) → MCP server (read-only tools) → database (≥1000 records, auto-loaded on first startup).
- One-command startup (`docker compose up --build` or a launch script); the backend runs in Docker Compose.
- A test that checks a tool's answer against known data, with no model credits needed.
- Deliverables: repo + README (persona, where to open, how to test, 3 example questions: lookup / rule-based recommendation / unanswerable), agent transcripts, a ~2-minute demo, and a one-page design-decisions note.
- Interview: they will change one detail in an example question; tools must be parameterised and answers checkable against the data.

**Open items raised:** Sarvam API base URL, model ID and tool-calling support; choice of dataset and persona; stack (suggested Python + SQLite-in-MCP + FastAPI + simple web UI).

**How checked:** Compared the summary against the PDF text directly (both pages).

### 2. Keep a transcript
**Asked:** "Also maintain a transcript file as we go ahead, as per the assignment requirement."

**Agent did:** Created this file at `docs/agent-transcript.md` in the project folder and noted where the raw Claude Code session log lives and how to export it.

**How checked:** n/a (documentation step).

### 3. Sarvam SDK setup (one working API call)
**Asked:** Pasted Sarvam's setup prompt: install the SDK, create `.env` holding `SARVAM_API_KEY` and gitignore it, write one script that makes a chat completion, then stop until the key is added. Language: JS/TS. Model `deepseekv4.1-flash-1017`, reasoning effort low. Initialise git.

**Agent did:**
- Read the Sarvam docs (open-weight models page and the DeepSeek V4.1 Flash 1017 page). Confirmed the model ID, that `reasoning_effort` accepts `low`/`high`/`max`/`none` with `high` as the default, that tool calling is supported, and that the JS call is `client.chat.completionsV2`.
- Ran `git init` and `npm init` (ESM), then installed `sarvamai`, the only dependency. Checked the SDK's type definitions to confirm `completionsV2` accepts `reasoning_effort`.
- Chose TypeScript run directly by Node 22 (built-in type stripping) and loaded `.env` with `node --env-file`, so no ts-node or dotenv is needed.
- Created `.env` (`SARVAM_API_KEY=`, left empty), `.gitignore` (`.env`, `node_modules/`), and `hello-sarvam.ts`. The key is read from the environment and is never printed or hardcoded.

**How checked:** `git status` shows `.env` and `node_modules/` are ignored. The script has not been run yet because it is waiting for the key.

### 4. First live API call
**Asked:** "I've pasted the key, now you can run and test."

**Agent did:** Ran `npm run hello`.

**How checked:** The model replied "Hello! It's nice to meet you." That confirms the key, the model ID `deepseekv4.1-flash-1017` and `reasoning_effort: "low"` are all accepted by Sarvam.

### 5. `.env.example` and a tool-calling smoke test
**Asked:** Add `.env.example` with `SARVAM_MODEL` and the API key, and run a tool-call test: give the model a dummy tool, ask something that needs it, and check that a tool call comes back. Report the tool call and the token usage.

**Agent did:**
- Added `.env.example` (`SARVAM_API_KEY=`, `SARVAM_MODEL=deepseekv4.1-flash-1017`) and appended `SARVAM_MODEL` to the local `.env`. The key was never read out or printed.
- Both scripts now read the model from `SARVAM_MODEL`, with a fallback default.
- Wrote `tool-call-test.ts` (`npm run tooltest`). It gives the model one dummy tool, `get_weather(city, unit)`, asks "What's the weather in Bengaluru right now, in celsius?", and exits non-zero if no tool call is returned.

**How checked:** Live run: `finish_reason: tool_calls`, one call `get_weather({"city":"Bengaluru","unit":"celsius"})`, content "I'll check that for you." Usage was 336 prompt + 65 completion = 401 total tokens, with 0 reasoning tokens and 0 cached. The script printed PASS.

### 6. Full tool round trip (fake tool result → final answer)
**Asked:** Send a fake weather result back as a tool message and print the model's final answer.

**Agent did:** Checked the SDK types: the tool message is `{role:"tool", content, tool_call_id}` and the assistant message carries `tool_calls`. Then extended `tool-call-test.ts`. After round 1, it appends the assistant's tool-call message plus a `tool` message with a fake result `{city:"Bengaluru", temperature:24, unit:"celsius", condition:"Partly cloudy", humidity:68}` and calls the model again.

**How checked:** Live run (`npm run tooltest`):
- Round 1: `get_weather({"city":"Bengaluru","unit":"celsius"})`. Usage 336 in / 73 out (36 reasoning), 256 cached.
- Round 2: `finish_reason: stop`. Final answer: "Right now in Bengaluru it's **24 °C** and partly cloudy, with humidity at 68%." Usage 431 in / 24 out (0 reasoning), 256 cached.
- Every number in the answer comes from the fake tool result (24, partly cloudy, 68%), so the model used the tool's data and did not make anything up.

### 7. Dataset and persona options (discussion)
**Asked:** "Let's discuss the options for that" (dataset and persona).

**Agent did:** Set out criteria taken from the brief: a shareable license, a date field and a category field (because the interview changes a month or category), a natural rule-based question, answers that can be checked with one SQL query, and at least 1000 rows that still fit in git. Compared four options: A. IPL cricket (Cricsheet), B. USDA nutrition, C. generated expenses, D. listening history. Recommended A, with B as a fallback. No decision has been made yet.

**How checked:** Not checked yet. The Cricsheet license and download size still need confirming before any code is written.

### 8. First commit
**Asked:** "First commit the changes so far."

**Agent did:** Staged everything, checked that `.env` was not in the staged files, and committed `5b889d5` on `master`: "Set up Sarvam SDK and verify tool calling with DeepSeek V4.1 Flash".

**How checked:** `git diff --cached --name-only` listed 7 files and no `.env`; `git log` shows the commit.

### 9. Chose dataset A (IPL) and downloaded it
**Asked:** "I want to go with dataset A. Download it as well, I want to see it once."

**Agent did:**
- Checked the license on cricsheet.org/licensing. IPL match data is under the **Open Data Commons Attribution License (ODC-By 1.0)**: redistribution is allowed if we credit Cricsheet and keep the license notice. `LICENSE.txt` ships inside the zip.
- Downloaded `ipl_male_csv2.zip` (6.5 MB) into `data/raw/` and extracted it to `data/raw/ipl_csv2/`: 2,489 files, about 95 MB. Each match has its own ball-by-ball CSV and `<id>_info.csv`, and there is one combined file, `all_matches.csv`.
- Profiled the data with a Python script. Findings below.

**How checked (profile output):** 295,732 deliveries, 1,243 matches, seasons 2007/08–2026 (2008-04-18 → 2026-05-31), 60 venues, 739 batters, 578 bowlers. Team names change over time (Delhi Daredevils→Capitals, Kings XI→Punjab Kings, RCB Bangalore→Bengaluru), and some season labels look odd ("2007/08", "2009/10", "2020/21"). The match winner, toss, player of the match and city are only in the `_info.csv` files.

**Sanity check against public records:** Computed the 2024 top run-scorers from `all_matches.csv`, summing `runs_off_bat` and excluding wides from balls faced. Kohli 741 (SR 154.7), Gaikwad 583, Parag 573, Head 567, Samson 531. These match the published 2024 Orange Cap table, so the data and the runs/balls rules are right.

### 10. Clean data, build SQLite, test it
**Asked:** "Don't commit the extracted folder, commit just the zip. For season, take the year and drop the month, and map old teams to new ones. The rest you can do as you recommend."

**Agent did:**
- `.gitignore`: added `data/raw/ipl_csv2/` (the extracted files) and `data/*.sqlite*`. Only the 6.6 MB zip is committed.
- Checked that every Cricsheet season label covers exactly one calendar year (2007/08 → 2008, 2009/10 → 2010, 2020/21 → 2020), so `season` = year of the match date.
- `src/db/normalize.ts` holds the cleaning rules in one place:
  - Team renames: Delhi Daredevils→Delhi Capitals, Kings XI Punjab→Punjab Kings, Royal Challengers Bangalore→Bengaluru, Rising Pune Supergiants→Supergiant. Deccan Chargers and Gujarat Lions are deliberately *not* mapped, because they were different franchises.
  - Venues: dropped the city suffix and merged renamed grounds (Feroz Shah Kotla→Arun Jaitley, Sardar Patel/Motera→Narendra Modi, Sheikh Zayed→Zayed, and others), going from 60 venue names to 37.
  - Ball parsing: "19.10" → over 20, ball 10. Phases: powerplay 1–6, middle 7–15, death 16–20.
- `src/db/load.ts` reads the zip with `fflate` and writes SQLite with Node's built-in `node:sqlite`. The tables are `matches` (from the `_info.csv` files: winner including super-over winners, result type, margin, D/L, toss, player of the match) and `deliveries` (with `season`, `over_number`, `phase` and `is_super_over` added). It builds into a temp file and renames it when done, so a half-built database never exists. `openDatabase()` builds it on first startup if it is missing. Build time is about 3.7 s.
- `test/db.test.ts` (`npm test`) has 9 tests: unit tests for each cleaning rule, plus tests on the real data built fresh from the zip into a temp directory.

**How checked:**
- SQL on the built database: 1,243 matches and 295,732 deliveries, the same as the raw CSV. Seasons run 2008–2026 with no odd labels, 15 teams remain and no old names. Results: 558 won by runs, 660 by wickets, 16 ties, 9 no result.
- Kohli 2024 = 741 runs off 479 balls (Orange Cap). The winners of each season's final for 2008–2025 match the known IPL champions, margins included. The 2026 final has not been checked independently.
- `npm test`: 9/9 pass. **Mutation check:** removing the Kings XI→Punjab Kings mapping made 2 tests fail, as it should. The file was then restored.

### 11. Example questions, MCP tools, tool tests
**Asked:** Approved the three example questions. Then, mid-way: "Before you go ahead with the MCP tools, first propose a plan." Approved the plan with two additions: "Wrap the MCP call with try/catch to avoid a crash, and use sort for team comparisons."

**Agent did:**
- **Computed expected answers independently first**, in Python from the raw CSV rather than the SQLite DB (`scripts/reference_answers.py`).
- **Changed Q2** from death overs to the powerplay. In the death-overs version the top 5 were already from 5 different teams, so the per-team rule never applied. With 2024 powerplay, ≥60 balls and 1 per team, Abhishek Sharma (behind Head, SRH) and Narine (behind Salt, KKR) are skipped. Shown to the user in the plan.
- Added a `non_boundary` column so fours exclude runs that were run, not hit to the boundary.
- `src/tools/cricket.ts` holds the plain query functions. The Q2 rule is two pure functions, `rankByStrikeRate` (SR desc, then runs, then name) and `applyTeamCap`.
- `src/mcp/server.ts`: stateless Streamable HTTP MCP server at `POST /mcp` with 5 read-only tools: `dataset_overview`, `search_players`, `player_batting_stats`, `pick_batters`, `compare_teams`. Inputs are validated with zod (season 2008–2026, phase enum, month 1–12), and every call is logged with its arguments and result.
- **try/catch:** each tool handler catches errors and returns an MCP `isError` result. The HTTP handler catches bad JSON and transport errors, returns a JSON-RPC error and keeps serving.
- **Sort:** `compare_teams` has `sort_by` (`win_pct` | `won` | `batting_run_rate` | `bowling_economy`). Economy sorts lowest first and the others highest first; null values go last, and ties are broken by team name.
- `test/tools.test.ts`: the rule on 6 made-up batters with a known answer, plus Q1, Q2, Q3, the team sorting and name resolution on real data.

**How checked:**
- Ran the server and called every tool through a real MCP client (`npm run mcp:check`).
  - Q1 = 973 runs / 640 balls / SR 152.03 / avg 81.08 / 4 hundreds / 83 fours / 38 sixes, matching the Python reference and Kohli's published 2016 season.
  - Q2 = Fraser-McGurk, Head, Salt, Ishan Kishan (161.49), Kohli (161.47), with Abhishek Sharma and Narine skipped. This matches the Python reference exactly.
- compare_teams for 2024: KKR 11 wins / 3 losses, GT 12 matches played (washed-out matches aren't in Cricsheet; this is now noted in the tool's output). Sorting is correct in both directions.
- Error paths: an ambiguous name returns candidates; an unknown player returns a clear error; season 2030 is rejected by the schema; a malformed HTTP body gets a JSON-RPC error and `/health` still answers.
- `npm test`: 18/18 pass. **Mutation check:** changing `n >= maxPerTeam` to `>` made 3 tests fail (two small-input rule tests and Q2). The file was then restored.
- Not directly tested: the try/catch around a tool that throws. No current input makes a tool throw; it is covered only by reading the code.

### 12. Chat service, tool loop and web client
**Asked:** Plan approved with these additions: "On startup connect to the MCP server and list the tools, don't hardcode them. Cap the tool loop at 5 and log every tool call. Log the full tool result, don't cap it. Retry Sarvam 420 and 500 with backoff." ("420" was taken to mean 429, the rate-limit code, and this was said to the user.)

**Agent did:**
- Found that the Sarvam SDK already silently retries 408/429/5xx twice. Turned that off (`maxRetries: 0`) and added `src/chat/retry.ts`: retries 429 and 5xx (including 503 model-overloaded) up to 3 times with 1s/2s/4s backoff plus jitter, logging each retry. Other errors such as 400 are not retried.
- `src/chat/mcp.ts`: at startup, connects to `MCP_URL` (retrying with backoff while the server starts), calls `listTools()` and converts each tool to OpenAI-style `tools`. `call()` catches every failure and returns it as an error result.
- `src/chat/agent.ts`: the loop. At most 5 tool rounds; if the model still wants tools after that, one final call with `tool_choice: "none"` forces an answer. Unknown tool names and bad JSON arguments go back to the model as errors. **Every tool call is logged with its full result**, plus token usage per model call. The system prompt says to answer only from tools and to call `dataset_overview` for questions that may not be covered.
- `src/chat/server.ts`: `GET /` (UI), `GET /api/tools`, `POST /api/chat`, `/health`. Each request gets an id in the logs; failures return 502 with a readable message.
- `public/index.html`: a single page with no framework. It has the three example questions as buttons, a small markdown renderer (tables, lists) that escapes HTML, and a collapsible "Tool calls" panel showing each call's arguments and raw JSON result.
- `test/agent.test.ts`: fake model and fake MCP, no credits. Covers a normal round trip, the 5-round limit followed by a forced final answer, unknown tool and bad JSON arguments, retries on 429/503 with growing delays, no retry on 400, and giving up after 3 retries.

**How checked:**
- `npm test`: 23/23 pass.
- Ran both services locally. The startup log shows 5 tools discovered from MCP; `/api/tools` lists the same 5.
- Live questions (DeepSeek V4.1 Flash through Sarvam):
  - Q1 → `player_batting_stats({player:"V Kohli", season:2016})` → 973 runs, SR 152.03 ✅ (3,182 tokens)
  - Q2 → `pick_batters({season:2024, phase:"powerplay", min_balls:60, count:5, max_per_team:1})` → the 5 expected picks, with Abhishek Sharma and Narine named as skipped ✅ (3,890 tokens)
  - Q3 → `dataset_overview` → "can't answer: no auction prices, salaries or contracts" ✅ (4,061 tokens)
  - Follow-up with history ("how does that compare with 2023?") → two `compare_teams` calls in one round → GT 9.46 best in 2023, KKR 10.82 7th. **Checked with a separate SQL query: correct.**
- Logs: each tool call has its round, name, arguments, duration and status, and the full result (65 lines for the pick_batters JSON, not cut short).
- Not exercised live: the 5-round limit and the Sarvam retries. Those are covered by the unit tests with a fake model only.

### 13. Docker Compose, checked from a clean clone
**Agent did:**
- `Dockerfile`: `node:22.22-slim` (TypeScript type stripping and `node:sqlite` are both built in), `npm ci --omit=dev`, runs as the `node` user. Only `src/`, `public/` and the zip are copied in. `.dockerignore` excludes `.env`, the extracted CSVs and any built DB.
- `docker-compose.yml`: an `mcp` service (port 8000, healthcheck on `/health` with a 60s start period, since the DB is built from the zip on first start) and a `chat` service (port 3000, `depends_on: mcp: service_healthy`, `restart: on-failure`). `SARVAM_API_KEY` is required: compose stops with a clear message if it is missing. `SARVAM_MODEL` defaults to the DeepSeek model.
- Docker on this machine refused the socket (the user isn't in the docker group), so the test used **rootless Podman**: started the user-level `podman.socket` for the session only, then `podman compose`, which runs the same Docker Compose v5.
- Fix found during the test: the Q3 answer claimed the data covers "bowling stats", but there is no individual bowling tool. Added `covers` and `not_covered_by_tools` lists to `dataset_overview`.

**How checked:**
- `git clone` of the repo into the scratchpad, plus `.env`, then `podman compose up --build`. Ready in 85s; logs show `[db] ... building from ipl_male_csv2.zip`, `built in 3.6s`, mcp healthy, then `[chat] discovered 5 tools from http://mcp:8000/mcp`.
- `GET /` returned 200. Q1, Q2 and Q3 through the containers gave the same correct answers as before. The chat log shows `round 1/5 tool ...` for each call, the mcp log shows the calls too, and `npm run mcp:check` from the host reaches port 8000.
- After the `dataset_overview` fix, re-asked Q3 locally: the answer now lists only what the tools cover. `npm test` 23/23.
- Cleanup: `podman compose down --rmi local`, deleted the clone (it held a copy of `.env`), stopped `podman.socket`.

### 14. Tidy scripts; answers state their scope
**Asked:** "Move hello-sarvam.ts and tool-call-test.ts into scripts/, and state the season and filters used in the answer."

**Agent did:**
- `git mv` both files into `scripts/` and updated the `hello` / `tooltest` npm scripts.
- Added a system-prompt rule: every stats answer starts with a one-line **Scope** giving the season(s) and every filter passed to the tools (phase with its overs, month, minimum balls, per-team limit, sort order), or "all seasons (2008-2026)" when no season was given. The tool results already contain these (`filters`, `rule`, `run_rates_cover`, `sorted_by`), so the model copies them rather than guessing.

**How checked:**
- `npm run hello` still works from the new path. `npm test`: 23/23.
- Asked 5 live questions; every answer began with a correct scope line:
  - Q1 → "Scope: IPL 2016 · all phases · all months · no minimum balls"
  - Q2 → "Scope: IPL 2024 · powerplay (overs 1-6) · min 60 balls faced · max 1 per team · ranked by strike rate · top 5 (30 batters eligible)"
  - Dhoni death-over sixes (no season) → "all seasons (2008-2026) · death overs (overs 16-20)"; 208 sixes, 3,468 runs, 1,982 balls. **SQL check: identical.**
  - 2023 death economy → "IPL 2023 · death overs · sorted by bowling economy, lowest first"; GT 9.46 ✅
  - Kohli April 2024 → "IPL 2024 · April (month 4)"; 319 runs off 211 balls. **SQL check: identical.**
- Not automated: the scope line comes from the prompt, so the unit tests don't check it.

### 15. Cleaner UI
**Asked:** "The UI looks basic. Make it cleaner and easier to read, especially the answers and the tool calls panel. Keep it simple though."

**Agent did:** Rewrote `public/index.html`, still one file with no framework or build step:
- A header with a live status (model and the number of MCP tools, from `/api/tools`) and a **New chat** button. The examples became cards labelled Lookup / Rule · recommendation / Not in the data, and they hide once a chat starts.
- Answers: the question appears as a right-aligned bubble and the answer as a card. The model's **"Scope:" line is shown as chips** (season, phase, min balls, …). Tables have header rows, and number columns are right-aligned with fixed-width digits. Ordered and unordered lists are rendered properly.
- Tool calls panel: a one-line summary ("1 tool call · 1 round · 4,048 tokens · 2.8s", plus "hit 5-round limit" when relevant). Each call is a row with its round, tool name, arguments as `key value` chips, duration and an error tag; clicking it shows the result as wrapped, colour-coded JSON (escaped before colouring).
- An animated "Looking it up…" state, errors with a **Try again** button, a textarea that grows as you type, dark mode, and spacing adjusted for phones.

**How checked:**
- Drove headless Chromium over the DevTools protocol (a scratchpad script): clicked the Q2 and Q3 examples against the live services, opened the tool panel and took screenshots in light mode at 1100px, dark mode, and an emulated 390px phone.
- The first screenshots showed the *old* page. Two of the agent's own server processes from earlier were still holding ports 3000 and 8000, so the new chat server had failed with EADDRINUSE. Stopped them by PID (confirmed first that they were its own `npm run` processes) and reshot.
- Fixes found in the screenshots: long JSON strings ran off the edge (the result box now wraps), the tagline wrapped awkwardly (shortened), and table padding was too wide on phones.
- Answers in the screenshots were still correct (the Q2 table and skipped players; Q3 "can't answer").

### 16. Show the available tools in the UI
**Asked:** "Show the tools available in the UI."

**Agent did:** The header status ("deepseekv4.1-flash-1017 · 5 MCP tools ▾") is now a button that opens an **Available tools** panel. The panel is built from `/api/tools`, which is what the chat service got from MCP `listTools()` at startup, so nothing about the tools is hardcoded in the page. For each tool it shows the name, the description (backticks shown as code), and each input with its type or allowed values, range, default, whether it's required, and its description. Huge maximums like `MAX_SAFE_INTEGER` are hidden.

**How checked:**
- Screenshots via headless Chromium at 1100px and 390px with the panel open. All 5 tools and their inputs match the MCP schema (e.g. `pick_batters`: season required 2008–2026; count 1–11 default 5; max_per_team default 1; min_balls ≥1 default 60).
- **Process mix-up again:** the first screenshots showed the old page. The chat server from the previous turn was still running (started 22:30), although `pkill -f` and the follow-up check had reported it stopped, so the new server had failed to bind port 3000. Killed it by PID, started the new one, confirmed the served HTML contained the panel, then reshot. At the end, stopped both servers by PID and confirmed with `ss` that ports 3000 and 8000 are free.

### 17. README, commit and push
**Asked:** "Go ahead with the readme and commit and push the code."

**Agent did:** Wrote `README.md`: who the app is for, architecture, how to run (`docker compose up --build`, then http://localhost:3000), how to run the tests, the small known input that proves the pick rule, the three example questions with expected answers, how to check an answer independently, data-cleaning notes, repo layout and the Cricsheet ODC-By attribution. The repo had no remote, so the agent created a private GitHub repository and pushed `master` to it.

**How checked:** `npm test` passed 23/23. The expected answers in the README were taken from the tool output and match `scripts/reference_answers.py` on the raw CSV (Q1 973 runs / 640 balls / SR 152.03; Q2 30 eligible, Abhishek Sharma and Narine skipped). `sqlite3` is not installed here, so the README's database check uses Node's built-in SQLite instead; it returned 973 runs / 640 balls. `git diff --cached --name-only` showed no `.env`, extracted CSVs or database.

### 18. Design note added; reference script takes arguments; push
**Asked:** "I've added the design doc, and you may update the ref answers and push the code."

**Agent did:** Read the user's `docs/design-decisions.md` (no secrets or personal details) and committed it unchanged. Rewrote `scripts/reference_answers.py` so it takes arguments, for checking a changed question in the interview: `batting --player --season --phase --month` and `pick --season --phase --month --count --max-per-team --min-balls`. It still reads only the raw CSV with the Python standard library, and uses the same definitions as the tools. Updated the README's "Checking an answer yourself" section and repo layout, then committed and pushed.

**How checked:** Ran the script and the tool functions on the same inputs; every field matched (runs, balls, SR, innings, dismissals, average, 4s, 6s, highest, 50s, 100s):
- Kohli 2016: 973 / 640 / 152.03 (Q1)
- Kohli April 2024: 319 / 211 / 151.18
- Dhoni death overs, all seasons: 3,468 / 1,982, 208 sixes
- 2024 powerplay pick (Q2): same 5 picks, Abhishek Sharma and Narine skipped
- New case, 2023 death overs, min 40 balls, max 2 per team: 35 eligible; V Shankar, Livingstone, Rashid Khan, SA Yadav, Stoinis; B Sai Sudharsan skipped (third Gujarat Titans batter)
An unknown player and `pick` without `--season` give clear errors.

### 19. Push the full session export
**Asked:** "Push the export file as well" (after running `/export`).

**Agent did:** Scanned the export for secrets and personal details before publishing it. Moved it to `docs/claude-code-session-export.txt`, replaced the git author email with `[email redacted]` and the local home path with `~`, linked it from the README, then committed and pushed.

**How checked:** No API key appears (the key was never read or printed in the session). Searches for key-like strings, emails, bearer tokens and GitHub tokens found only the git email (redacted) and a package checksum from `package-lock.json`. After redacting, searches for the email and home path return 0 matches.

### 20. Short README; repo made public
**Asked:** "Make the repo public and keep the readme simple and short, while covering all the asked things."

**Agent did:** Cut the README from 150 to about 80 lines. It keeps everything the assignment asks for: who it's for, how to run it and where to open it, how to run the test, the small known input that proves the rule, the three example questions with expected results, and the Cricsheet attribution. It also keeps how to check an answer and links to the design note and transcripts. Committed, pushed, and changed the GitHub repo's visibility to public.

**How checked:** Every number in the README matches the tests and `reference_answers.py`. `gh repo view` reports the repo as PUBLIC.

### 21. Prerequisites in the README
**Asked:** "Add a short prerequisite section as well in readme."

**Agent did:** Added a Prerequisites section listing Docker with Compose v2, a Sarvam API key, Node.js 22.13 or newer for running the tests without Docker, and Python 3 and `unzip` for the check script. Committed and pushed.

**How checked:** The Node minimum is 22.13, not 22.5. In 22.5 to 22.12, `node:sqlite` needs the `--experimental-sqlite` flag, which our npm scripts don't pass. Development used Node 22.22, and the Docker image is `node:22.22-slim`.
