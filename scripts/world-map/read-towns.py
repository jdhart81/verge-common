#!/usr/bin/env python3
"""The towns a person outside the United States can type (docs/WORLD_MAP.md, WM7), from GeoNames (CC BY 4.0).

    read-towns.py <folder with CA.txt ..., admin1CodesASCII.txt and countryInfo.txt> <out/towns.json>

Every place with people counted in it or that is a seat of government. Where a country has few such
records, every town and village of it. One row for each country: {state, short, towns: ["Name|Province|lon|lat|size"]}.
"""
import json, math, sys
from pathlib import Path

folder, out = Path(sys.argv[1]), sys.argv[2]
province = {c[0]: c[1].removesuffix(" Province") for c in (l.rstrip("\n").split("\t") for l in open(folder / "admin1CodesASCII.txt", encoding="utf8"))}
country = {c[0]: c[4] for c in (l.rstrip("\n").split("\t") for l in open(folder / "countryInfo.txt", encoding="utf8") if not l.startswith("#"))}
GONE = {"PPLX", "PPLQ", "PPLH", "PPLW", "PPLCH"}
rows = []
for path in sorted(folder.glob("??.txt")):
    if path.stem == "US": continue
    places = [c for c in (l.rstrip("\n").split("\t") for l in open(path, encoding="utf8")) if c[6] == "P" and c[7] not in GONE and "|" not in c[1]]
    counted = [c for c in places if int(c[14] or 0) > 0 or c[7].startswith("PPLA") or c[7] == "PPLC"]
    seen, towns = set(), []
    for c in sorted(counted if len(counted) >= 2000 else places, key=lambda c: -int(c[14] or 0)):
        people = int(c[14] or 0); where = province.get(f"{path.stem}.{c[10]}", ""); key = (c[1].lower(), where)
        if key in seen or not 1 < len(c[1]) < 50: continue
        seen.add(key); towns.append(f"{c[1]}|{where}|{float(c[5]):.3f}|{float(c[4]):.3f}|{max(1, min(9, round(math.log10(people) * 1.5))) if people else 1}")
    rows.append({"state": "Georgia (country)" if path.stem == "GE" else country[path.stem], "short": path.stem, "towns": towns})
json.dump(rows, open(out, "w", encoding="utf8"), ensure_ascii=False, separators=(",", ":"))
print(", ".join(f"{r['state']} {len(r['towns'])}" for r in rows))
