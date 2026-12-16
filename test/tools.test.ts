// Tool tests: the selection rule on a small, hand-made input, then each
// example question checked against answers computed independently from the
// raw CSV (Python reference script). No model credits needed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { openDatabase } from "../src/db/load.ts";
import {
  applyTeamCap, compareTeams, datasetOverview, pickBatters, playerBattingStats, rankByStrikeRate, searchPlayers,
  type Candidate,
} from "../src/tools/cricket.ts";

// ---- The rule on a small, known input ------------------------------------

const c = (player: string, team: string, runs: number, balls: number): Candidate =>
  ({ player, team, runs, balls, strike_rate: (100 * runs) / balls });

const SMALL = [
  c("A1", "Alpha", 200, 100), // SR 200
  c("A2", "Alpha", 190, 100), // SR 190 -> skipped when max 1 per team
  c("B1", "Beta", 180, 100),  // SR 180
  c("B2", "Beta", 90, 50),    // SR 180, fewer runs than B1 -> ranks after B1
  c("C1", "Gamma", 150, 100), // SR 150
  c("D1", "Delta", 120, 100), // SR 120
];

test("rank: strike rate desc, ties broken by more runs", () => {
  assert.deepEqual(rankByStrikeRate(SMALL).map((x) => x.player), ["A1", "A2", "B1", "B2", "C1", "D1"]);
});

test("rule: max 1 per team skips the second Alpha and Beta batters", () => {
  const { picked, skipped } = applyTeamCap(rankByStrikeRate(SMALL), 4, 1);
  assert.deepEqual(picked.map((x) => x.player), ["A1", "B1", "C1", "D1"]);
  assert.deepEqual(skipped.map((x) => x.player), ["A2", "B2"]);
});

test("rule: max 2 per team takes the top 4 in order, nothing skipped", () => {
  const { picked, skipped } = applyTeamCap(rankByStrikeRate(SMALL), 4, 2);
  assert.deepEqual(picked.map((x) => x.player), ["A1", "A2", "B1", "B2"]);
  assert.deepEqual(skipped, []);
});

test("rule: returns fewer picks when not enough teams qualify", () => {
  const { picked } = applyTeamCap(rankByStrikeRate(SMALL), 10, 1);
  assert.equal(picked.length, 4); // only 4 distinct teams
});

// ---- Example questions against the real data ------------------------------

const db = openDatabase();

test("Q1 lookup: Kohli in IPL 2016", () => {
  const s = playerBattingStats(db, "Virat Kohli", { season: 2016 });
  assert.ok(!("error" in s));
  assert.equal(s.player, "V Kohli");
  assert.deepEqual(
    { runs: s.runs, balls: s.balls_faced, sr: s.strike_rate, avg: s.average, hundreds: s.hundreds, fours: s.fours, sixes: s.sixes },
    { runs: 973, balls: 640, sr: 152.03, avg: 81.08, hundreds: 4, fours: 83, sixes: 38 },
  );
});

test("Q2 rule: 2024 powerplay, >=60 balls, 1 per team, pick 5", () => {
  const r = pickBatters(db, { season: 2024, phase: "powerplay", count: 5, max_per_team: 1, min_balls: 60 });
  assert.equal(r.eligible_batters, 30);
  assert.deepEqual(
    r.picked.map((p) => [p.player, p.strike_rate]),
    [["J Fraser-McGurk", 250.94], ["TM Head", 208.29], ["PD Salt", 185], ["Ishan Kishan", 161.49], ["V Kohli", 161.47]],
  );
  assert.deepEqual(r.skipped_due_to_team_limit.map((p) => p.player), ["Abhishek Sharma", "SP Narine"]);
});

test("Q3 unanswerable: auction prices are listed as not in the dataset", () => {
  assert.ok(datasetOverview(db).not_in_dataset.some((x) => x.includes("auction")));
});

test("group comparison: compare_teams sorts by the chosen metric", () => {
  const econ = compareTeams(db, 2024, "death", "bowling_economy").teams.map((t) => t.bowling_economy as number);
  assert.deepEqual(econ, [...econ].sort((a, b) => a - b)); // ascending
  const wins = compareTeams(db, 2024).teams;
  assert.equal(wins[0].team, "Kolkata Knight Riders"); // 2024 champions, 11 wins / 3 losses
  assert.deepEqual([wins[0].won, wins[0].lost], [11, 3]);
});

test("search_players resolves full names to scorecard names", () => {
  assert.equal(searchPlayers(db, "Travis Head").matches[0].player, "TM Head");
  assert.ok("error" in playerBattingStats(db, "Sachin Bradman"));
});
