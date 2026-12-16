"""Independent check of the tool answers, computed from the RAW Cricsheet CSV (not the SQLite DB).

Uses only the Python standard library and shares no code with the app, so it catches
mistakes in the loader or the SQL. First extract the zip:
    unzip -o data/raw/ipl_male_csv2.zip -d data/raw/ipl_csv2

Examples (the first and fourth reproduce the README's Q1 and Q2):
    python3 -I scripts/reference_answers.py batting --player "V Kohli" --season 2016
    python3 -I scripts/reference_answers.py batting --player "V Kohli" --season 2024 --month 4
    python3 -I scripts/reference_answers.py batting --player "MS Dhoni" --phase death   # all seasons
    python3 -I scripts/reference_answers.py pick --season 2024 --phase powerplay --count 5 --max-per-team 1 --min-balls 60
    python3 -I scripts/reference_answers.py pick --season 2023 --phase death --max-per-team 2

Player names are Cricsheet's ("V Kohli", "TM Head"); the app's search_players tool shows them.
Same definitions as the tools: season = year of the match date; super overs excluded;
balls faced exclude wides; fours exclude non-boundary 4s; "retired hurt" is not a dismissal;
powerplay = overs 1-6, middle = 7-15, death = 16-20; a batter's team is the one they faced most balls for.
"""
import argparse, collections, csv

ALIAS = {"Delhi Daredevils": "Delhi Capitals", "Kings XI Punjab": "Punjab Kings",
         "Royal Challengers Bangalore": "Royal Challengers Bengaluru",
         "Rising Pune Supergiants": "Rising Pune Supergiant"}
PHASES = {"powerplay": (1, 6), "middle": (7, 15), "death": (16, 20)}

ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
ap.add_argument("--csv", default="data/raw/ipl_csv2/all_matches.csv")
sub = ap.add_subparsers(dest="cmd", required=True)
for name in ("batting", "pick"):
    p = sub.add_parser(name)
    p.add_argument("--season", type=int, required=(name == "pick"),
                   help="required" if name == "pick" else "omit for all seasons")
    p.add_argument("--phase", choices=PHASES)
    p.add_argument("--month", type=int, choices=range(1, 13), metavar="1-12")
b, k = sub.choices["batting"], sub.choices["pick"]
b.add_argument("--player", required=True, help='Cricsheet name, e.g. "V Kohli"')
k.add_argument("--count", type=int, default=5)
k.add_argument("--max-per-team", type=int, default=1)
k.add_argument("--min-balls", type=int, default=60)
a = ap.parse_args()

def keep(r):
    if int(r["innings"]) > 2:  # 3+ are super overs
        return False
    if a.season is not None and int(r["start_date"][:4]) != a.season:
        return False
    if a.month is not None and int(r["start_date"][5:7]) != a.month:
        return False
    if a.phase:
        over = int(r["ball"].split(".")[0]) + 1
        lo, hi = PHASES[a.phase]
        if not lo <= over <= hi:
            return False
    return True


rows = [r for r in csv.DictReader(open(a.csv)) if keep(r)]
scope = (f"season={a.season or 'all'} phase={a.phase or 'all'} month={a.month or 'all'}")

if a.cmd == "batting":
    faced = [r for r in rows if r["striker"] == a.player]
    if not faced:
        raise SystemExit(f"No balls faced by {a.player!r} for {scope}. Check the Cricsheet spelling.")
    runs = sum(int(r["runs_off_bat"]) for r in faced)
    balls = sum(1 for r in faced if not r["wides"])
    per_match = collections.Counter()
    for r in faced:
        per_match[r["match_id"]] += int(r["runs_off_bat"])
    innings = len({r["match_id"] for r in rows if a.player in (r["striker"], r["non_striker"])})
    outs = sum(1 for r in rows if r["player_dismissed"] == a.player and r["wicket_type"] != "retired hurt")
    fours = sum(1 for r in faced if r["runs_off_bat"] == "4" and not r["non_boundary"])
    sixes = sum(1 for r in faced if r["runs_off_bat"] == "6")
    print(f"{a.player} | {scope}")
    print(f"  runs={runs} balls={balls} SR={100 * runs / balls:.2f} innings={innings} dismissals={outs} "
          f"avg={'n/a' if not outs else f'{runs / outs:.2f}'}")
    print(f"  4s={fours} 6s={sixes} highest={max(per_match.values())} "
          f"50s={sum(50 <= v < 100 for v in per_match.values())} 100s={sum(v >= 100 for v in per_match.values())}")

else:
    st = collections.defaultdict(lambda: {"runs": 0, "balls": 0, "team": collections.Counter()})
    for r in rows:
        s = st[r["striker"]]
        s["runs"] += int(r["runs_off_bat"])
        if not r["wides"]:
            s["balls"] += 1
            s["team"][ALIAS.get(r["batting_team"], r["batting_team"])] += 1
    elig = sorted(((p, s["runs"], s["balls"], 100 * s["runs"] / s["balls"], s["team"].most_common(1)[0][0])
                   for p, s in st.items() if s["balls"] >= a.min_balls),
                  key=lambda x: (-x[3], -x[1], x[0]))  # SR desc, then runs desc, then name
    print(f"pick | {scope} min_balls={a.min_balls} max_per_team={a.max_per_team} count={a.count}")
    print(f"  eligible batters: {len(elig)}")
    picked, skipped, per_team = [], [], collections.Counter()
    for p in elig:
        if len(picked) == a.count:
            break
        if per_team[p[4]] >= a.max_per_team:
            skipped.append(p)
            continue
        picked.append(p)
        per_team[p[4]] += 1
    for i, p in enumerate(picked, 1):
        print(f"  {i}. {p[0]:20} {p[4]:28} runs={p[1]:<4} balls={p[2]:<4} SR={p[3]:.2f}")
    for p in skipped:
        print(f"  skipped (team limit): {p[0]} ({p[4]}) SR={p[3]:.2f}")
