// Data-layer tests: cleaning rules on small inputs, then the real database
// checked against publicly known IPL results. No model credits needed.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { openDatabase, parseCsvLine } from "../src/db/load.ts";
import { normalizeTeam, normalizeVenue, parseBall, phaseOf, seasonFromDate } from "../src/db/normalize.ts";

test("renamed franchises map to their current name; different franchises don't", () => {
  assert.equal(normalizeTeam("Delhi Daredevils"), "Delhi Capitals");
  assert.equal(normalizeTeam("Kings XI Punjab"), "Punjab Kings");
  assert.equal(normalizeTeam("Royal Challengers Bangalore"), "Royal Challengers Bengaluru");
  assert.equal(normalizeTeam("Deccan Chargers"), "Deccan Chargers");
  assert.equal(normalizeTeam("Gujarat Lions"), "Gujarat Lions");
});

test("venues lose the city suffix and renamed grounds merge", () => {
  assert.equal(normalizeVenue("MA Chidambaram Stadium, Chepauk, Chennai"), "MA Chidambaram Stadium");
  assert.equal(normalizeVenue("Feroz Shah Kotla"), "Arun Jaitley Stadium");
  assert.equal(normalizeVenue("Sardar Patel Stadium, Motera"), "Narendra Modi Stadium");
});

test("season is the match year, not Cricsheet's '2020/21' label", () => {
  assert.equal(seasonFromDate("2008-04-18"), 2008);
  assert.equal(seasonFromDate("2020-11-10"), 2020);
});

test("ball and phase parsing", () => {
  assert.deepEqual(parseBall("0.1"), { over: 1, ballInOver: 1 });
  assert.deepEqual(parseBall("19.10"), { over: 20, ballInOver: 10 }); // not 19.1
  assert.equal(phaseOf(6), "powerplay");
  assert.equal(phaseOf(7), "middle");
  assert.equal(phaseOf(16), "death");
});

test("CSV parser keeps commas inside quotes", () => {
  assert.deepEqual(parseCsvLine('1,"Eden Gardens, Kolkata",x'), ["1", "Eden Gardens, Kolkata", "x"]);
});

describeRealData();

function describeRealData() {
  let db: DatabaseSync;
  before(() => {
    // Build a fresh copy from the committed zip so the test also covers first startup.
    db = openDatabase(join(mkdtempSync(join(tmpdir(), "ipl-")), "ipl.sqlite"));
  });
  const one = (sql: string, ...p: (string | number)[]) => ({ ...db.prepare(sql).get(...p) });

  test("loads every match and delivery from the zip", () => {
    assert.deepEqual(one("SELECT COUNT(*) n FROM matches"), { n: 1243 });
    assert.deepEqual(one("SELECT COUNT(*) n FROM deliveries"), { n: 295732 });
  });

  test("no old team names remain", () => {
    const old = ["Delhi Daredevils", "Kings XI Punjab", "Royal Challengers Bangalore"];
    const n = one(
      `SELECT COUNT(*) n FROM deliveries WHERE batting_team IN (?,?,?) OR bowling_team IN (?,?,?)`,
      ...old, ...old,
    );
    assert.deepEqual(n, { n: 0 });
  });

  test("Kohli scored 741 off 479 balls in 2024 (Orange Cap)", () => {
    const r = one(
      `SELECT SUM(runs_off_bat) runs, SUM(wides = 0) balls FROM deliveries
       WHERE season = 2024 AND striker = 'V Kohli' AND is_super_over = 0`,
    );
    assert.deepEqual(r, { runs: 741, balls: 479 });
  });

  test("known champions: 2008 RR, 2016 SRH, 2024 KKR", () => {
    const champ = (s: number) =>
      one(`SELECT winner FROM matches WHERE season = ? ORDER BY date DESC LIMIT 1`, s).winner;
    assert.equal(champ(2008), "Rajasthan Royals");
    assert.equal(champ(2016), "Sunrisers Hyderabad");
    assert.equal(champ(2024), "Kolkata Knight Riders");
  });
}
