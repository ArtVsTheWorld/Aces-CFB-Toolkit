# Standard roster name calibration

The December 1, 2026 ESPN pull returned 15,824 unique athletes across 138 FBS teams. It reads every division in the standings tree, including the Sun Belt divisions, and requests up to 200 athletes per team. The aggregate data records the endpoint templates, capture time, counts, and snapshot SHA-256.

| 85-player roster median | ESPN resample | Requested benchmark | Generated |
| --- | ---: | ---: | ---: |
| Repeated first-name slots | 6 | 6 | 6 |
| Repeated surname slots | 4 | 5 | 5 |
| U.S. top-100 first names | 24 | 24 | 24 |
| U.S. top-100 surnames | 17 | 19 | 19 |

The ESPN column uses 150 draws without replacement per team. Given names use the top 100 from the bundled SSA male birth-cohort data for 2003–2008. Surnames use the bundled 2020 Census ranking. Spelling comparisons fold case, accents, and apostrophe variants. A repeat slot counts each use beyond the first within that roster.

Generated names blend national FBS counts with nine hometown regions. Frequent names can repeat with a small penalty. Approved names absent from the sample remain rare, and full-name collisions are rejected. Name weights do not use skin tone. The separate optional appearance and name mixes retain their own pools.

To collect and evaluate a new snapshot locally, create an `outputs` directory for the athlete-level file. Commit only the aggregate JSON.

```sh
python scripts/fetch-fbs-roster-names.py 2026 outputs/espn-2026-fbs-roster-snapshot.json
node scripts/build-fbs-name-frequencies.mjs outputs/espn-2026-fbs-roster-snapshot.json src/main/tools/rosterGenerator/data/fbs-name-frequencies.json
node scripts/benchmark-fbs-roster-names.mjs outputs/espn-2026-fbs-roster-snapshot.json 150 27901
```

The generated benchmark uses the Toolkit’s name picker with 150 simulated rosters per team and samples each team’s observed hometown mix. The 10th–90th percentile ranges were 3–10 repeated first-name slots, 2–8 repeated surname slots, 19–29 top-100 first names, and 14–24 top-100 surnames. No 85-player batch contained a duplicate full name.
