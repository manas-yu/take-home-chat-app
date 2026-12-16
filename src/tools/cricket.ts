// Read-only query logic behind the MCP tools. Plain functions over a SQLite
// handle, so tests can call them without MCP or a model.
//
// Counting rules (standard scorecard conventions):
//  - Super overs are excluded from all stats.
//  - Batter runs = runs_off_bat. Balls faced = every delivery except wides.
//  - Strike rate = 100 * runs / balls faced.
//  - Fours/sixes = runs_off_bat of 4/6 that reached the boundary (non_boundary = 0).
//  - Dismissals count every way out except "retired hurt", including run-outs
//    at the non-striker's end.
import type { DatabaseSync, SQLInputValue } from "node:sqlite";

export type Phase = "powerplay" | "middle" | "death";
export const PHASE_OVERS: Record<Phase, string> = {
  powerplay: "overs 1-6",
  middle: "overs 7-15",
  death: "overs 16-20",
};

export interface Filters {
  season?: number;
  phase?: Phase;
  month?: number; // 1-12
}

const round = (n: number, dp = 2) => Math.round(n * 10 ** dp) / 10 ** dp;

/** WHERE clause over `deliveries` for the common filters. */
function where(f: Filters, extra: string[] = [], extraParams: SQLInputValue[] = []) {
  const clauses = ["is_super_over = 0", ...extra];
  const params: SQLInputValue[] = [...extraParams];
  if (f.season !== undefined) { clauses.push("season = ?"); params.push(f.season); }
  if (f.phase !== undefined) { clauses.push("phase = ?"); params.push(f.phase); }
  if (f.month !== undefined) { clauses.push("CAST(substr(date, 6, 2) AS INTEGER) = ?"); params.push(f.month); }
  return { sql: clauses.join(" AND "), params };
}

function describe(f: Filters): string {
  const parts = [f.season ? `IPL ${f.season}` : "all IPL seasons (2008-2026)"];
  if (f.phase) parts.push(`${f.phase} (${PHASE_OVERS[f.phase]})`);
  if (f.month) parts.push(`matches in month ${f.month}`);
  return parts.join(", ");
}

// ---------------------------------------------------------------- dataset_overview

export function datasetOverview(db: DatabaseSync) {
  const seasons = db.prepare("SELECT season, COUNT(*) AS matches FROM matches GROUP BY season ORDER BY season").all();
  const teams = db
    .prepare("SELECT team, MIN(season) AS first_season, MAX(season) AS last_season FROM (SELECT team1 AS team, season FROM matches UNION ALL SELECT team2, season FROM matches) GROUP BY team ORDER BY team")
    .all();
  return {
    source: "Cricsheet ball-by-ball IPL data (ODC-By 1.0)",
    seasons,
    teams,
    phases: PHASE_OVERS,
    covers: [
      "batting stats per player (runs, balls, strike rate, average, 50s/100s, 4s/6s) by season, phase or month",
      "batter picks ranked by strike rate with a per-team limit",
      "team results per season (played, won, lost, win %) and team batting run rate / bowling economy, overall or by phase",
    ],
    not_covered_by_tools: ["individual bowler stats (wickets, economy per bowler)", "fielding stats", "head-to-head match lists"],
    notes: [
      "Team names use current names: Delhi Daredevils→Delhi Capitals, Kings XI Punjab→Punjab Kings, Royal Challengers Bangalore→Royal Challengers Bengaluru.",
      "Player names are as on scorecards, e.g. 'V Kohli', 'MS Dhoni'. Use search_players to resolve a name.",
    ],
    not_in_dataset: [
      "auction prices, salaries or contracts",
      "player age, nationality, role or batting/bowling style",
      "injuries, squads or availability",
      "fantasy points or fantasy credits",
      "weather, pitch reports, attendance",
      "anything after the 2026 season, or predictions",
    ],
  };
}

// ---------------------------------------------------------------- search_players

export function searchPlayers(db: DatabaseSync, query: string, limit = 10) {
  const q = query.trim();
  const tokens = q.split(/\s+/);
  const surname = tokens[tokens.length - 1];
  const rows = db
    .prepare(
      `SELECT striker AS player, COUNT(*) AS balls_faced, MIN(season) AS first_season, MAX(season) AS last_season
       FROM deliveries WHERE is_super_over = 0 AND (striker LIKE ? OR striker LIKE ?)
       GROUP BY striker ORDER BY balls_faced DESC`,
    )
    .all(`%${q}%`, `%${surname}%`) as { player: string; balls_faced: number; first_season: number; last_season: number }[];

  // "Virat Kohli" -> "V Kohli": surname must match a word, first name must match the initials.
  const first = tokens.length > 1 ? tokens[0][0].toUpperCase() : null;
  const scored = rows.filter((r) => {
    if (r.player.toLowerCase() === q.toLowerCase()) return true;
    if (r.player.toLowerCase().includes(q.toLowerCase())) return true;
    const words = r.player.split(" ");
    const hasSurname = words.some((w) => w.toLowerCase() === surname.toLowerCase());
    return hasSurname && (first === null || words[0][0].toUpperCase() === first);
  });
  return { query: q, matches: scored.slice(0, limit) };
}

/** Exact scorecard name, or an error listing candidates. */
function resolvePlayer(db: DatabaseSync, name: string): { player: string } | { error: string; candidates: unknown[] } {
  const exact = db.prepare("SELECT 1 FROM deliveries WHERE striker = ? LIMIT 1").get(name);
  if (exact) return { player: name };
  const { matches } = searchPlayers(db, name, 5);
  if (matches.length === 1) return { player: matches[0].player };
  if (matches.length === 0) return { error: `No batter matching '${name}' in the IPL data.`, candidates: [] };
  return { error: `'${name}' matches several players; call again with one exact name.`, candidates: matches };
}

// ---------------------------------------------------------------- player_batting_stats

export function playerBattingStats(db: DatabaseSync, name: string, f: Filters = {}) {
  const r = resolvePlayer(db, name);
  if ("error" in r) return r;
  const player = r.player;

  const faced = where(f, ["striker = ?"], [player]);
  const totals = db
    .prepare(
      `SELECT COALESCE(SUM(runs_off_bat),0) AS runs, COALESCE(SUM(wides = 0),0) AS balls,
              COALESCE(SUM(runs_off_bat = 4 AND non_boundary = 0),0) AS fours,
              COALESCE(SUM(runs_off_bat = 6 AND non_boundary = 0),0) AS sixes
       FROM deliveries WHERE ${faced.sql}`,
    )
    .get(...faced.params) as { runs: number; balls: number; fours: number; sixes: number };

  const crease = where(f, ["(striker = ? OR non_striker = ?)"], [player, player]);
  const { innings } = db
    .prepare(`SELECT COUNT(DISTINCT match_id) AS innings FROM deliveries WHERE ${crease.sql}`)
    .get(...crease.params) as { innings: number };

  const out = where(f, ["player_dismissed = ?", "wicket_type <> 'retired hurt'"], [player]);
  const { outs } = db.prepare(`SELECT COUNT(*) AS outs FROM deliveries WHERE ${out.sql}`).get(...out.params) as { outs: number };

  const perMatch = db
    .prepare(`SELECT match_id, SUM(runs_off_bat) AS runs FROM deliveries WHERE ${faced.sql} GROUP BY match_id`)
    .all(...faced.params) as { runs: number }[];

  const teams = db
    .prepare(`SELECT batting_team AS team, COUNT(*) AS balls FROM deliveries WHERE ${faced.sql} GROUP BY batting_team ORDER BY balls DESC`)
    .all(...faced.params) as { team: string }[];

  return {
    player,
    filters: describe(f),
    teams: teams.map((t) => t.team),
    innings,
    runs: totals.runs,
    balls_faced: totals.balls,
    strike_rate: totals.balls ? round((100 * totals.runs) / totals.balls) : null,
    dismissals: outs,
    average: outs ? round(totals.runs / outs) : null,
    highest_score: perMatch.length ? Math.max(...perMatch.map((m) => m.runs)) : null,
    fifties: perMatch.filter((m) => m.runs >= 50 && m.runs < 100).length,
    hundreds: perMatch.filter((m) => m.runs >= 100).length,
    fours: totals.fours,
    sixes: totals.sixes,
  };
}

// ---------------------------------------------------------------- pick_batters

export interface Candidate {
  player: string;
  team: string;
  runs: number;
  balls: number;
  strike_rate: number; // unrounded, used for ranking
}

/** Highest strike rate first; ties broken by more runs, then name. */
export function rankByStrikeRate(cands: Candidate[]): Candidate[] {
  return [...cands].sort((a, b) => b.strike_rate - a.strike_rate || b.runs - a.runs || a.player.localeCompare(b.player));
}

/**
 * The selection rule: walk the ranked list and take each batter unless their
 * team already has `maxPerTeam` picks. Stops at `count` picks.
 */
export function applyTeamCap(ranked: Candidate[], count: number, maxPerTeam: number) {
  const picked: Candidate[] = [];
  const skipped: Candidate[] = [];
  const perTeam = new Map<string, number>();
  for (const c of ranked) {
    if (picked.length === count) break;
    const n = perTeam.get(c.team) ?? 0;
    if (n >= maxPerTeam) { skipped.push(c); continue; }
    picked.push(c);
    perTeam.set(c.team, n + 1);
  }
  return { picked, skipped };
}

export interface PickOptions extends Filters {
  season: number;
  count?: number;
  max_per_team?: number;
  min_balls?: number;
}

export function pickBatters(db: DatabaseSync, opts: PickOptions) {
  const { count = 5, max_per_team = 1, min_balls = 60, ...f } = opts;
  const w = where(f);
  // Per batter and team; a batter's team is the one they faced most balls for.
  const rows = db
    .prepare(
      `SELECT striker AS player, batting_team AS team, SUM(runs_off_bat) AS runs, SUM(wides = 0) AS balls
       FROM deliveries WHERE ${w.sql} GROUP BY striker, batting_team`,
    )
    .all(...w.params) as { player: string; team: string; runs: number; balls: number }[];

  const byPlayer = new Map<string, { runs: number; balls: number; team: string; teamBalls: number }>();
  for (const r of rows) {
    const p = byPlayer.get(r.player) ?? { runs: 0, balls: 0, team: r.team, teamBalls: -1 };
    p.runs += r.runs;
    p.balls += r.balls;
    if (r.balls > p.teamBalls) { p.team = r.team; p.teamBalls = r.balls; }
    byPlayer.set(r.player, p);
  }
  const eligible: Candidate[] = [...byPlayer.entries()]
    .filter(([, p]) => p.balls >= min_balls)
    .map(([player, p]) => ({ player, team: p.team, runs: p.runs, balls: p.balls, strike_rate: (100 * p.runs) / p.balls }));

  const ranked = rankByStrikeRate(eligible);
  const { picked, skipped } = applyTeamCap(ranked, count, max_per_team);
  const fmt = (c: Candidate, i?: number) => ({
    ...(i !== undefined ? { rank: i + 1 } : {}),
    player: c.player, team: c.team, runs: c.runs, balls_faced: c.balls, strike_rate: round(c.strike_rate),
  });
  return {
    rule: `Batters in ${describe(f)} with at least ${min_balls} balls faced, ranked by strike rate; at most ${max_per_team} per team; pick ${count}.`,
    eligible_batters: eligible.length,
    picked: picked.map(fmt),
    skipped_due_to_team_limit: skipped.map((c) => ({ ...fmt(c), reason: `${c.team} already has ${max_per_team} pick(s)` })),
    note: picked.length < count ? `Only ${picked.length} batters satisfy the rule.` : undefined,
  };
}

// ---------------------------------------------------------------- compare_teams

export const TEAM_SORT_KEYS = ["win_pct", "won", "batting_run_rate", "bowling_economy"] as const;
export type TeamSortKey = (typeof TEAM_SORT_KEYS)[number];

export function compareTeams(db: DatabaseSync, season: number, phase?: Phase, sort_by: TeamSortKey = "win_pct") {
  const results = db
    .prepare(
      `SELECT team,
              COUNT(*) AS played,
              SUM(winner = team) AS won,
              SUM(winner IS NOT NULL AND winner <> team) AS lost,
              SUM(winner IS NULL) AS no_result
       FROM (SELECT team1 AS team, winner FROM matches WHERE season = ?
             UNION ALL SELECT team2, winner FROM matches WHERE season = ?)
       GROUP BY team`,
    )
    .all(season, season) as { team: string; played: number; won: number; lost: number; no_result: number }[];

  const w = where({ season, phase });
  const bat = new Map(
    (db.prepare(
      `SELECT batting_team AS team, SUM(runs_off_bat + extras) AS runs, SUM(wides = 0 AND noballs = 0) AS legal_balls
       FROM deliveries WHERE ${w.sql} GROUP BY batting_team`,
    ).all(...w.params) as { team: string; runs: number; legal_balls: number }[]).map((r) => [r.team, r]),
  );
  const bowl = new Map(
    (db.prepare(
      `SELECT bowling_team AS team, SUM(runs_off_bat + extras) AS runs, SUM(wides = 0 AND noballs = 0) AS legal_balls
       FROM deliveries WHERE ${w.sql} GROUP BY bowling_team`,
    ).all(...w.params) as { team: string; runs: number; legal_balls: number }[]).map((r) => [r.team, r]),
  );
  const rpo = (r?: { runs: number; legal_balls: number }) => (r && r.legal_balls ? round((6 * r.runs) / r.legal_balls) : null);

  const teams = results
    .map((t) => ({
      ...t,
      win_pct: t.played - t.no_result ? round((100 * t.won) / (t.played - t.no_result), 1) : null,
      batting_run_rate: rpo(bat.get(t.team)),
      bowling_economy: rpo(bowl.get(t.team)),
    }))
    .sort((a, b) => {
      // Lower economy is better, so it sorts ascending; everything else descending.
      // Missing values (e.g. no balls bowled in a phase) always go last.
      const av = a[sort_by], bv = b[sort_by];
      if (av === null || bv === null) return av === bv ? a.team.localeCompare(b.team) : av === null ? 1 : -1;
      const diff = sort_by === "bowling_economy" ? av - bv : bv - av;
      return diff || a.team.localeCompare(b.team);
    });

  return {
    season,
    sorted_by: sort_by === "bowling_economy" ? "bowling_economy (lowest first)" : `${sort_by} (highest first)`,
    run_rates_cover: phase ? `${phase} (${PHASE_OVERS[phase]})` : "whole innings",
    definitions: "Matches abandoned without a ball bowled are not in the data. win_pct excludes no-results; super-over wins count as wins; run rate and economy are runs per 6 legal balls, extras included.",
    teams,
  };
}
