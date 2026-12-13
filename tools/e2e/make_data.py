"""Dati di prova inventati per le verifiche nel browser (nessun dato personale, nessuna fonte esterna).

Crea le istantanee nel formato pubblicato dal server (manifest, riferimento, una stagione per file):
    python3 -I tools/e2e/make_data.py <cartella-di-lavoro>/e2e
→ <cartella>/data/v1/manifest.json, ref-….json, m-2122-….json … m-2627-….json
e anche <cartella>/trades-big.json (registro di prova con circa 80 trade).

Squadre vere, risultati casuali ma realistici (Poisson), sei stagioni dal 2021/22.
Stagione in corso: giocate le partite fino al 6/11/2026, da giocare le successive;
l'8/11/2026 c'è Napoli–Lazio (gli script di prova la cercano).
"""
import datetime as dt
import hashlib
import json
import math
import os
import random
import sys

OUT = sys.argv[1] if len(sys.argv) > 1 else "e2e"
random.seed(2026)
EPOCH = dt.date(1970, 1, 1)
CUTOFF = dt.date(2026, 11, 6)  # partite giocate fino a questo giorno compreso

LEAGUES = [
    ("I1", "Serie A", "ITA", "Italia", 1, 1, ["Inter", "Milan", "Juventus", "Napoli", "Roma", "Lazio", "Atalanta", "Fiorentina", "Bologna", "Torino",
                                             "Genoa", "Udinese", "Lecce", "Cagliari", "Verona", "Empoli", "Monza", "Como", "Parma", "Sassuolo"]),
    ("E0", "Premier League", "ENG", "Inghilterra", 1, 10, ["Arsenal", "Man City", "Liverpool", "Chelsea", "Tottenham", "Man United", "Newcastle", "Aston Villa",
                                                           "Brighton", "West Ham", "Fulham", "Brentford", "Crystal Palace", "Everton", "Wolves", "Bournemouth",
                                                           "Nott'm Forest", "Leeds", "Burnley", "Sunderland"]),
    ("SP1", "La Liga", "ESP", "Spagna", 1, 20, ["Real Madrid", "Barcelona", "Ath Madrid", "Sevilla", "Betis", "Villarreal", "Sociedad", "Ath Bilbao", "Valencia",
                                               "Celta", "Osasuna", "Getafe", "Girona", "Mallorca", "Alaves", "Vallecano", "Espanol", "Elche", "Levante", "Oviedo"]),
    ("D1", "Bundesliga", "GER", "Germania", 1, 40, ["Bayern Munich", "Dortmund", "Leverkusen", "RB Leipzig", "Stuttgart", "Ein Frankfurt", "Freiburg", "Wolfsburg",
                                                    "M'gladbach", "Hoffenheim", "Werder Bremen", "Union Berlin", "Mainz", "Augsburg", "Heidenheim", "St Pauli",
                                                    "Hamburg", "FC Koln"]),
    ("D2", "2. Bundesliga", "GER", "Germania", 2, 41, ["Hertha", "Schalke 04", "Hannover", "Darmstadt", "Kaiserslautern", "Nurnberg", "Fortuna Dusseldorf",
                                                       "Karlsruhe", "Paderborn", "Bochum", "Kiel", "Magdeburg", "Elversberg", "Greuther Furth", "Braunschweig",
                                                       "Munster", "Bielefeld", "Dresden"]),
]

teams, team_id = [], {}
for code, _n, country, *_rest, names in LEAGUES:
    for nm in names:
        team_id[(country, nm)] = len(teams) + 1
        teams.append([len(teams) + 1, country, nm, "ok", None])
strength = {i: (random.uniform(0.75, 1.35), random.uniform(0.75, 1.3)) for i in range(1, len(teams) + 1)}  # attacco, difesa (più alto = subisce di più)


def poisson(lam):
    l, k, p = math.exp(-lam), 0, 1.0
    while True:
        p *= random.random()
        if p <= l:
            return k
        k += 1


def rounds(ids):
    """Calendario all'italiana (metodo del cerchio): andata, poi ritorno a campi invertiti."""
    arr = ids[:]
    out = []
    for r in range(len(arr) - 1):
        out.append([(arr[i], arr[-1 - i]) if (r + i) % 2 == 0 else (arr[-1 - i], arr[i]) for i in range(len(arr) // 2)])
        arr = [arr[0]] + [arr[-1]] + arr[1:-1]
    return out + [[(a, h) for h, a in rd] for rd in out]


def odds(p, margin=1.06):
    return round(max(1.01, 1 / (p * margin)), 2)


cols = {}
mid = 0
for season_year in range(2021, 2027):
    season = f"{season_year}/{(season_year + 1) % 100:02d}"
    C = cols.setdefault(season, {k: [] for k in ["id", "lg", "d", "ko", "h", "a", "fh", "fa", "hh", "ha", "shh", "sha", "soh", "soa", "coh", "coa",
                                                  "yeh", "yea", "reh", "rea", "oh", "od", "oa", "oo", "ou", "ch", "cd", "ca", "co", "cu", "bh", "bd", "ba", "gm", "gb"]})
    start = dt.date(season_year, 8, 15) + dt.timedelta(days=(5 - dt.date(season_year, 8, 15).weekday()) % 7)  # primo sabato dopo il 15 agosto
    for code, _n, country, *_rest, names in LEAGUES:
        ids = [team_id[(country, nm)] for nm in names]
        random.shuffle(ids)
        rs = rounds(ids)
        target = -1
        if code == "I1" and season_year == 2026:
            # Napoli–Lazio all'8 novembre 2026, con il Napoli in casa
            nap, laz = team_id[("ITA", "Napoli")], team_id[("ITA", "Lazio")]
            k = next(i for i, rd in enumerate(rs[: len(rs) // 2]) if any({h, a} == {nap, laz} for h, a in rd))
            rs[k] = [(nap, laz) if {h, a} == {nap, laz} else (h, a) for h, a in rs[k]]
            target = (dt.date(2026, 11, 8) - start).days // 7
            rs[k], rs[target] = rs[target], rs[k]
            # ritorno: Lazio in casa
            half = len(rs) // 2
            for i in range(half, len(rs)):
                rs[i] = [(laz, nap) if {h, a} == {nap, laz} else (h, a) for h, a in rs[i]]
        for r, rd in enumerate(rs):
            sat = start + dt.timedelta(days=7 * r)
            for j, (h, a) in enumerate(rd):
                day = sat + dt.timedelta(days=1 if (j % 3 == 2) else 0)
                if code == "I1" and season_year == 2026 and r == target and h == team_id[("ITA", "Napoli")] and a == team_id[("ITA", "Lazio")]:
                    day = dt.date(2026, 11, 8)
                mid += 1
                lh = 1.45 * strength[h][0] * strength[a][1]
                la = 1.15 * strength[a][0] * strength[h][1]
                played = day <= CUTOFF
                fh, fa = (poisson(lh), poisson(la)) if played else (None, None)
                if played:
                    hh = sum(1 for _ in range(fh) if random.random() < 0.45)
                    ha = sum(1 for _ in range(fa) if random.random() < 0.45)
                else:
                    hh = ha = None
                # quote dal modello "vero" (con margine) e chiusura poco diversa
                ph = min(0.85, max(0.08, 0.46 + (lh - la) * 0.22)); pd = 0.26; pa = max(0.05, 1 - ph - pd)
                po = min(0.85, max(0.2, 1 - math.exp(-(lh + la)) * (1 + (lh + la) + (lh + la) ** 2 / 2)))
                row = dict(id=mid, lg=code, d=(day - EPOCH).days, ko=((day - EPOCH).days * 1440 + 14 * 60), h=h, a=a, fh=fh, fa=fa, hh=hh, ha=ha)
                if played:
                    soh, soa = fh + poisson(3.2), fa + poisson(2.8)
                    row.update(shh=soh + poisson(7), sha=soa + poisson(6), soh=soh, soa=soa, coh=poisson(5.2), coa=poisson(4.4), yeh=poisson(1.8), yea=poisson(2.0),
                               reh=1 if random.random() < 0.05 else 0, rea=1 if random.random() < 0.06 else 0)
                    # minuti dei gol: Germania completi con la squadra; Serie A e Premier solo i minuti, una parte delle partite
                    if code in ("D1", "D2") or (code in ("I1", "E0") and random.random() < 0.4):
                        g1 = sorted(random.sample(range(1, 47), hh + ha)) if hh + ha <= 46 else []
                        g2 = sorted(random.sample(range(46, 96), fh - hh + fa - ha))
                        sides = ["h"] * hh + ["a"] * ha
                        random.shuffle(sides)
                        s2 = ["h"] * (fh - hh) + ["a"] * (fa - ha)
                        random.shuffle(s2)
                        toks = [f"{m}{s}" for m, s in zip(g1, sides)] + [f"{m}{s}" for m, s in zip(g2, s2)]
                        if code in ("D1", "D2"):
                            row["gm"] = ",".join(toks)
                            row["gb"] = "|".join(f"Giocatore {k + 1}" for k in range(len(toks)))
                        else:
                            row["gm"] = ",".join(t[:-1] for t in toks)
                row.update(oh=odds(ph), od=odds(pd), oa=odds(pa), oo=odds(po), ou=odds(1 - po),
                           ch=round(odds(ph) * random.uniform(0.92, 1.08), 2), cd=odds(pd), ca=round(odds(pa) * random.uniform(0.92, 1.08), 2),
                           co=odds(po), cu=odds(1 - po))
                if played and code in ("I1", "E0", "SP1", "D1"):
                    row.update(bh=round(odds(ph, 1.01), 2), bd=odds(pd, 1.01), ba=odds(pa, 1.01))
                for k in C:
                    C[k].append(row.get(k))

# 1.20: qualche partita di Champions (coppa europea) e di Coppa Italia (coppa nazionale) per Lazio e Roma nella stagione in corso
EXTRA = [("CL", "Champions League", "UEFA", "Europa", 0, 5, "europe"), ("CI", "Coppa Italia", "ITA", "Italia", 0, 3, "cup")]
for nm in ["Sporting CP", "Paris SG", "Benfica", "Club Brugge"]:
    team_id[("UEFA", nm)] = len(teams) + 1
    teams.append([len(teams) + 1, "UEFA", nm, "ok", None])
C = cols["2026/27"]
for k, (day, code, h, a, fh, fa, gm) in enumerate([
    ((2026, 9, 17), "CL", ("ITA", "Roma"), ("UEFA", "Benfica"), 2, 1, "12h,40a,77h"),
    ((2026, 10, 1), "CL", ("UEFA", "Club Brugge"), ("ITA", "Lazio"), 0, 2, "33a,88a"),
    ((2026, 10, 22), "CL", ("ITA", "Lazio"), ("UEFA", "Sporting CP"), 1, 1, "20h,65a"),
    ((2026, 11, 4), "CL", ("UEFA", "Paris SG"), ("ITA", "Roma"), 2, 2, "5h,30a,52h,90a"),
    ((2026, 9, 24), "CI", ("ITA", "Lazio"), ("ITA", "Genoa"), 3, 0, "10h,44h,81h"),
    ((2026, 10, 29), "CI", ("ITA", "Roma"), ("ITA", "Torino"), 1, 0, None),
]):
    mid += 1
    d = (dt.date(*day) - EPOCH).days
    row = dict(id=mid, lg=code, d=d, ko=d * 1440 + 19 * 60, h=team_id[h], a=team_id[a], fh=fh, fa=fa, hh=None, ha=None, gm=gm)
    for key in C:
        C[key].append(row.get(key))

os.makedirs(f"{OUT}/data/v1", exist_ok=True)
gen = "2026-11-06T07:55:00Z"
man = {"v": 1, "generatedAt": gen, "seasons": []}
for s, C in sorted(cols.items()):
    order = sorted(range(len(C["id"])), key=lambda i: (C["d"][i], C["ko"][i], C["id"][i]))
    doc = {"v": 1, "season": s, "n": len(order), "updatedAt": gen, **{k: [v[i] for i in order] for k, v in C.items()}}
    txt = json.dumps(doc, separators=(",", ":"))
    p = f"v1/m-{s[2:4]}{s[5:7]}-{hashlib.sha1(txt.encode()).hexdigest()[:12]}.json"
    open(f"{OUT}/data/{p}", "w").write(txt)
    man["seasons"].append({"season": s, "path": p, "n": doc["n"], "updatedAt": gen})
ref = {"v": 1, "leagues": [dict(code=c, name=n, country=co, countryName=cn, tier=t, sort=so, kind="league") for c, n, co, cn, t, so, _ in LEAGUES]
       + [dict(code=c, name=n, country=co, countryName=cn, tier=t, sort=so, kind=k) for c, n, co, cn, t, so, k in EXTRA], "teams": teams}
txt = json.dumps(ref)
p = f"v1/ref-{hashlib.sha1(txt.encode()).hexdigest()[:12]}.json"
open(f"{OUT}/data/{p}", "w").write(txt)
man["ref"] = {"path": p}
open(f"{OUT}/data/v1/manifest.json", "w").write(json.dumps(man))

# registro di prova: circa 80 trade tra ottobre e oggi, gli ultimi due aperti
LG = ["Serie A", "Premier League", "Bundesliga", "La Liga", "2. Bundesliga"]
ST = ["Over 1° tempo", "Lay the draw", "Under 2,5", "Back favorito", ""]
MK = [("o05ht", "Over 0,5 1° tempo"), ("x", "Pareggio"), ("u25", "Under 2,5"), ("1", "Vittoria casa")]
names = [t[2] for t in teams if t[1] in ("ITA", "ENG", "GER", "ESP")]
trades, tid = [], 1_790_000_000_000
for day in range(61):
    d = dt.date(2026, 10, 1) + dt.timedelta(days=day)
    if random.random() < 0.45 and d != dt.date(2026, 11, 30):
        continue
    n = random.choice([1, 1, 2, 2, 3, 4, 6]) if d != dt.date(2026, 11, 30) else 2
    prev_lost = False
    for k in range(n):
        tid += random.randint(20, 90) * 60000
        q = round(random.uniform(1.4, 3.2), 2)
        res = random.choices(["won", "lost", "exit"], [0.5, 0.42, 0.08])[0] if d != dt.date(2026, 11, 30) else "open"
        mk = random.choice(MK)
        a, b = random.sample(names, 2)
        trades.append({"id": tid, "d": d.isoformat(), "lg": random.choice(LG), "m": f"{a} – {b}", "mk": mk[1], "mkey": mk[0],
                       "side": "lay" if random.random() < 0.3 else "back", "q": q, "s": 10 * (2 if prev_lost and random.random() < 0.5 else 1), "comm": 5,
                       "res": res, "exitpl": round(random.uniform(-4, 4), 2) if res == "exit" else None, "st": random.choice(ST), "n": "",
                       "cl": round(q * random.uniform(0.9, 1.1), 2) if random.random() < 0.6 else None})
        prev_lost = res == "lost"
json.dump(trades, open(f"{OUT}/trades-big.json", "w"), ensure_ascii=False)
print(f"{mid} partite, {len(teams)} squadre, {len(trades)} trade → {OUT}/data e {OUT}/trades-big.json")
