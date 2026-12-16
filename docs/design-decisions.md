# Design decisions

## 1. Database: SQLite inside the MCP server

**The question it serves:** "Pick 5 powerplay batters from IPL 2024: at least 60 balls faced, no two from the same team, highest strike rate."

- **What I chose:** SQLite (Node's built-in `node:sqlite`) inside the MCP server. On first start it builds `data/ipl.sqlite` from the committed Cricsheet zip. Most of the data is one `deliveries` table with one row per ball (\~296k rows); there is also a smaller `matches` table.
- **Why:**
  - This question is a filter plus a `GROUP BY`: keep 2024 powerplay balls, then add up runs and balls faced for each batter. Keeping the data at ball level makes that one query.
  - The data is read-only after loading, so a separate database server would add a container and no benefit.
  - At load time: season from the match date, old team names mapped to current ones, and a phase for every over. All tools see the same cleaned data.
- **Trade-off:** every fresh container rebuilds the database (\~4 s at startup). I chose that over committing a \~100 MB extracted CSV folder or a binary `.sqlite` file. 

## 2. The rule is code in a tool, not reasoning by the model

- **What I chose:** `pick_batters` ranks batters by strike rate (ties go to more runs, then name) and applies the per-team cap in plain functions (`rankByStrikeRate`, `applyTeamCap` in `src/tools/cricket.ts`). The model picks the arguments and words the answer. The system prompt tells it not to re-rank or recompute numbers.
- **Why:**
  - Sorting 30 batters and applying a cap is where a language model is likely to slip, and checking a prompt-based rule costs credits on every run.
  - In code the same inputs always give the same picks. A test runs the rule on six made-up batters whose answer can be worked out by hand, and needs no model credits.
  - The tool also returns who was skipped and why (Abhishek Sharma and Narine, because their teams already had a pick). The user can see the rule was applied, not just trust it.

- **Trade-off:** less flexible. A rule the tool doesn't support (e.g. "rank by average", "pick bowlers") needs a new parameter or a new tool. The model can't improvise it, and the system prompt tells it to say so.

## 3. Deliberately left out: tools for individual bowlers

- To keep the scope small and correct. Bowler economy has subtle rules (byes and leg-byes aren't charged to the bowler, wides and no-balls aren't legal balls), and getting them right with tests took priority over adding a sixth tool.
- It isn't hidden. `dataset_overview` lists it under `not_covered_by_tools`, so the app says it can't answer bowler questions instead of guessing. That entry was added after a test answer claimed the data covered "bowling stats".
