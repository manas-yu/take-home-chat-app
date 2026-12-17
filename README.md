# IPL Stats Chat

Ask questions about IPL cricket in plain English. Answers come from ball-by-ball data (2008–2026), so you don't have to filter a spreadsheet by hand.

**Who it's for:** a fantasy-cricket player or cricket analyst who would otherwise open a spreadsheet of deliveries to answer "how did X bat in season Y?" or "pick me 5 powerplay batters, one per team".

**How it works:** web page → chat service → DeepSeek V4.1 Flash on Sarvam. The chat service lists the tools from the MCP server at startup and calls whichever one the model picks. The MCP server answers from SQLite, which is built from the committed Cricsheet zip on first start.

## Prerequisites

- **Docker with Compose v2**, to run the app.
- **A Sarvam API key** (`SARVAM_API_KEY`).
- **Node.js 22.13 or newer**, to run the tests without Docker (it uses Node's built-in `node:sqlite`).
- **Python 3 and `unzip`**, only if you want to use the check script.

## Run

```bash
cp .env.example .env      # add your SARVAM_API_KEY
docker compose up --build
```

Open **http://localhost:3000**. The panel under each answer shows the tool calls, and `docker compose logs -f` shows each call with its full result.

## Test

```bash
npm ci && npm test        # no model credits used
```

The rule is checked on a small known input in `test/tools.test.ts`:

| Batter | Team | SR |
|---|---|---|
| A1 | Alpha | 200 |
| A2 | Alpha | 190 |
| B1 | Beta | 180 |
| B2 | Beta | 180 |
| C1 | Gamma | 150 |
| D1 | Delta | 120 |

With 4 picks and at most 1 per team, the result must be **A1, B1, C1, D1**, with A2 and B2 reported as skipped. Other tests check the three questions below against the real data, how the data is loaded, and the chat loop, using a fake model.

## Example questions

**1. Lookup:** "How many runs did Virat Kohli score in IPL 2016, and at what strike rate?"

→ `player_batting_stats`: **973 runs off 640 balls, strike rate 152.03**.

**2. Rule / recommendation:** "Pick 5 powerplay batters from IPL 2024: at most 1 per team, at least 60 balls faced, ranked by strike rate."

→ `pick_batters`:

| Batter | Team | Strike rate |
|---|---|---|
| Fraser-McGurk | DC | 250.94 |
| Head | SRH | 208.29 |
| Salt | KKR | 185.00 |
| Ishan Kishan | MI | 161.49 |
| Kohli | RCB | 161.47 |

Abhishek Sharma (SRH) and Narine (KKR) are left out because their teams already have a pick.

**3. Not in the data:** "How much did RCB pay for Kohli in the 2025 auction?"

→ `dataset_overview`: the app says it can't answer, because the data has no auction or salary information.

## Check an answer yourself

This independent script reads the raw CSV:

```bash
unzip -o data/raw/ipl_male_csv2.zip -d data/raw/ipl_csv2
python3 -I scripts/reference_answers.py batting --player "V Kohli" --season 2016
python3 -I scripts/reference_answers.py pick --season 2024 --phase powerplay --max-per-team 1
```

It takes `--season`, `--phase`, `--month`, `--count`, `--max-per-team` and `--min-balls`.

**Data notes:**
- A season is the year of the match.
- Renamed teams use their current name, e.g. Kings XI Punjab → Punjab Kings.
- Super overs are excluded.

## More

- [docs/design-decisions.md](docs/design-decisions.md): one-page design note.
- [docs/agent-transcript.md](docs/agent-transcript.md) and [docs/claude-code-session-export.txt](docs/claude-code-session-export.txt): coding-agent transcripts.

Data from [Cricsheet](https://cricsheet.org), licensed under [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/).
