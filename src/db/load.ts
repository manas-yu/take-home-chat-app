// Builds data/ipl.sqlite from the committed Cricsheet zip on first startup.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { unzipSync, strFromU8 } from "fflate";
import { normalizeTeam, normalizeVenue, parseBall, phaseOf, seasonFromDate } from "./normalize.ts";

const ROOT = resolve(import.meta.dirname, "../..");
export const DEFAULT_ZIP = resolve(ROOT, "data/raw/ipl_male_csv2.zip");
export const DEFAULT_DB = resolve(ROOT, "data/ipl.sqlite");

const SCHEMA = `
CREATE TABLE matches (
  match_id        INTEGER PRIMARY KEY,
  season          INTEGER NOT NULL,   -- calendar year of the match
  date            TEXT NOT NULL,      -- YYYY-MM-DD (first day if it ran over midnight)
  match_number    INTEGER,            -- league match number; NULL for playoffs
  venue           TEXT NOT NULL,
  city            TEXT,
  team1           TEXT NOT NULL,
  team2           TEXT NOT NULL,
  toss_winner     TEXT,
  toss_decision   TEXT,               -- 'bat' | 'field'
  winner          TEXT,               -- includes super-over winners; NULL for no result
  result          TEXT NOT NULL,      -- 'runs' | 'wickets' | 'tie' | 'no result'
  win_margin      INTEGER,            -- runs or wickets, per result
  method          TEXT,               -- 'D/L' when rain-adjusted
  player_of_match TEXT
);
CREATE TABLE deliveries (
  match_id        INTEGER NOT NULL REFERENCES matches(match_id),
  season          INTEGER NOT NULL,
  date            TEXT NOT NULL,
  venue           TEXT NOT NULL,
  innings         INTEGER NOT NULL,   -- 1, 2; 3+ are super overs
  is_super_over   INTEGER NOT NULL,
  over_number     INTEGER NOT NULL,   -- 1..20
  ball_in_over    INTEGER NOT NULL,
  phase           TEXT NOT NULL,      -- 'powerplay' (1-6) | 'middle' (7-15) | 'death' (16-20)
  batting_team    TEXT NOT NULL,
  bowling_team    TEXT NOT NULL,
  striker         TEXT NOT NULL,
  non_striker     TEXT NOT NULL,
  bowler          TEXT NOT NULL,
  runs_off_bat    INTEGER NOT NULL,
  extras          INTEGER NOT NULL,
  wides           INTEGER NOT NULL,
  noballs         INTEGER NOT NULL,
  byes            INTEGER NOT NULL,
  legbyes         INTEGER NOT NULL,
  penalty         INTEGER NOT NULL,
  non_boundary    INTEGER NOT NULL,   -- 1 if a 4/6 was run, not hit to the rope
  wicket_type     TEXT,
  player_dismissed TEXT,
  fielder         TEXT
);
CREATE INDEX idx_del_season_striker ON deliveries(season, striker);
CREATE INDEX idx_del_season_bowler  ON deliveries(season, bowler);
CREATE INDEX idx_del_match          ON deliveries(match_id);
CREATE INDEX idx_matches_season     ON matches(season);
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT);
`;

// Minimal CSV line parser: handles quoted fields with commas and "" escapes.
// Cricsheet files have no embedded newlines.
export function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQuotes) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') inQuotes = false;
      else cur += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ",") { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

const lines = (text: string) => text.split(/\r?\n/).filter((l) => l.length > 0);
const int = (s: string) => (s === "" ? 0 : Number(s));
const orNull = (s: string | undefined) => (s === undefined || s === "" ? null : s);

type MatchInfo = Record<string, string | string[]>;

function parseInfo(text: string): MatchInfo {
  const info: MatchInfo = {};
  for (const line of lines(text)) {
    const [kind, key, ...rest] = parseCsvLine(line);
    if (kind !== "info") continue;
    if (key === "team" || key === "date") {
      ((info[key] as string[] | undefined) ?? (info[key] = [])).push(rest[0]);
    } else if (!(key in info)) {
      info[key] = rest[0]; // first value wins (e.g. player_of_match)
    }
  }
  return info;
}

export function buildDatabase(zipPath = DEFAULT_ZIP, dbPath = DEFAULT_DB): void {
  const files = unzipSync(readFileSync(zipPath), {
    filter: (f) => f.name === "all_matches.csv" || f.name.endsWith("_info.csv"),
  });

  mkdirSync(dirname(dbPath), { recursive: true });
  const tmp = `${dbPath}.building`;
  rmSync(tmp, { force: true });
  const db = new DatabaseSync(tmp);
  db.exec(SCHEMA);
  db.exec("BEGIN");

  const insMatch = db.prepare(`INSERT INTO matches VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  let matchCount = 0;
  for (const [name, bytes] of Object.entries(files)) {
    if (!name.endsWith("_info.csv")) continue;
    const i = parseInfo(strFromU8(bytes));
    const date = (i.date as string[])[0].replaceAll("/", "-");
    const [team1, team2] = (i.team as string[]).map(normalizeTeam);
    const outcome = i.outcome as string | undefined; // 'tie' | 'no result'
    const winnerRaw = (i.winner ?? i.eliminator) as string | undefined;
    const result = outcome ?? (i.winner_runs ? "runs" : "wickets");
    insMatch.run(
      Number(i.match_id ?? name.replace("_info.csv", "")),
      seasonFromDate(date),
      date,
      i.match_number ? Number(i.match_number) : null,
      normalizeVenue(i.venue as string),
      orNull(i.city as string),
      team1,
      team2,
      i.toss_winner ? normalizeTeam(i.toss_winner as string) : null,
      orNull(i.toss_decision as string),
      winnerRaw ? normalizeTeam(winnerRaw) : null,
      result,
      outcome ? null : Number(i.winner_runs ?? i.winner_wickets),
      orNull(i.method as string),
      orNull(i.player_of_match as string),
    );
    matchCount++;
  }

  const insDel = db.prepare(
    `INSERT INTO deliveries VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  );
  const [header, ...rows] = lines(strFromU8(files["all_matches.csv"]));
  const col = Object.fromEntries(parseCsvLine(header).map((h, idx) => [h, idx]));
  for (const line of rows) {
    const r = parseCsvLine(line);
    const get = (k: string) => r[col[k]];
    const { over, ballInOver } = parseBall(get("ball"));
    const innings = Number(get("innings"));
    insDel.run(
      Number(get("match_id")),
      seasonFromDate(get("start_date")),
      get("start_date"),
      normalizeVenue(get("venue")),
      innings,
      innings > 2 ? 1 : 0,
      over,
      ballInOver,
      phaseOf(over),
      normalizeTeam(get("batting_team")),
      normalizeTeam(get("bowling_team")),
      get("striker"),
      get("non_striker"),
      get("bowler"),
      int(get("runs_off_bat")),
      int(get("extras")),
      int(get("wides")),
      int(get("noballs")),
      int(get("byes")),
      int(get("legbyes")),
      int(get("penalty")),
      get("non_boundary") ? 1 : 0,
      orNull(get("wicket_type")),
      orNull(get("player_dismissed")),
      orNull(get("fielder_1")),
    );
  }

  const meta = db.prepare("INSERT INTO meta VALUES (?, ?)");
  meta.run("source", "Cricsheet IPL (ipl_male_csv2.zip), ODC-By 1.0");
  meta.run("matches", String(matchCount));
  meta.run("deliveries", String(rows.length));
  db.exec("COMMIT");
  db.close();
  renameSync(tmp, dbPath); // only a complete database ever appears at dbPath
}

/** Opens the database read-only, building it from the zip first if it doesn't exist. */
export function openDatabase(dbPath = DEFAULT_DB, zipPath = DEFAULT_ZIP): DatabaseSync {
  if (!existsSync(dbPath)) {
    const t = Date.now();
    console.error(`[db] ${dbPath} not found, building from ${zipPath} ...`);
    buildDatabase(zipPath, dbPath);
    console.error(`[db] built in ${((Date.now() - t) / 1000).toFixed(1)}s`);
  }
  return new DatabaseSync(dbPath, { readOnly: true });
}

// `npm run db:build` forces a rebuild.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  rmSync(DEFAULT_DB, { force: true });
  const db = openDatabase();
  console.log(db.prepare("SELECT key, value FROM meta").all());
}
