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
