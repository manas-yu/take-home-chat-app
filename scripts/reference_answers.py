# Usage: python3 -I scripts/reference_answers.py data/raw/ipl_csv2/all_matches.csv
# Independent reference answers from the RAW Cricsheet CSV (not the SQLite DB).
import csv, sys, collections
ALIAS = {"Delhi Daredevils":"Delhi Capitals","Kings XI Punjab":"Punjab Kings",
         "Royal Challengers Bangalore":"Royal Challengers Bengaluru","Rising Pune Supergiants":"Rising Pune Supergiant"}
rows = [r for r in csv.DictReader(open(sys.argv[1])) if int(r["innings"]) <= 2]
year = lambda r: r["start_date"][:4]

# Q1: Kohli 2016
k = [r for r in rows if year(r) == "2016" and r["striker"] == "V Kohli"]
runs = sum(int(r["runs_off_bat"]) for r in k); balls = sum(1 for r in k if not r["wides"])
fours = sum(1 for r in k if r["runs_off_bat"] == "4" and r["non_boundary"] == ""); sixes = sum(1 for r in k if r["runs_off_bat"] == "6")
inns = len({r["match_id"] for r in k})
outs = sum(1 for r in rows if year(r) == "2016" and r["player_dismissed"] == "V Kohli" and r["wicket_type"] not in ("retired hurt",))
print(f"Q1 Kohli 2016: runs={runs} balls={balls} SR={100*runs/balls:.2f} innings={inns} outs={outs} avg={runs/outs:.2f} 4s={fours} 6s={sixes}")

# Q2: powerplay (1-6) 2024, >=60 balls, max 1 per team, top 5 by SR
st = collections.defaultdict(lambda: {"runs":0,"balls":0,"team":collections.Counter()})
for r in rows:
    if year(r) != "2024" or int(r["ball"].split(".")[0]) + 1 > 6: continue
    s = st[r["striker"]]; s["runs"] += int(r["runs_off_bat"])
    if not r["wides"]: s["balls"] += 1; s["team"][ALIAS.get(r["batting_team"], r["batting_team"])] += 1
elig = sorted(((p, s["runs"], s["balls"], 100*s["runs"]/s["balls"], s["team"].most_common(1)[0][0]) for p, s in st.items() if s["balls"] >= 60),
              key=lambda x: (-x[3], -x[1], x[0]))
print(f"Q2 eligible batters: {len(elig)}")
picked, per_team = [], collections.Counter()
for p in elig:
    if len(picked) == 5: break
    if per_team[p[4]] >= 1: print(f"   skipped (team cap): {p[0]} {p[4]} SR {p[3]:.2f}"); continue
    picked.append(p); per_team[p[4]] += 1
for p in picked: print(f"   {p[0]:18} {p[4]:28} runs={p[1]} balls={p[2]} SR={p[3]:.2f}")
print("   top 8 eligible before cap:", [(p[0], p[4][:3], round(p[3],1)) for p in elig[:8]])
