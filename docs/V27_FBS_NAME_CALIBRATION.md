# Standard roster name calibration

The December 1, 2026 ESPN pull returned 15,824 unique athletes across 138 FBS teams. It reads every division in the standings tree, including the Sun Belt divisions, and requests up to 200 athletes per team. The aggregate data records the endpoint templates, capture time, counts, and snapshot SHA-256.

| 85-player roster median | ESPN resample | Requested benchmark | Generated |
| --- | ---: | ---: | ---: |
| Repeated first-name slots | 6 | 6 | 6 |
| Repeated surname slots | 4 | 5 | 4 |
| U.S. top-100 first names | 24 | 24 | 24 |
| U.S. top-100 surnames | 17 | 19 | 19 |

The ESPN column uses 150 draws without replacement per team. Given names use the top 100 from the bundled SSA male birth-cohort data for 2003–2008. Surnames use the bundled 2020 Census ranking. Spelling comparisons fold case, accents, and apostrophe variants. A repeat slot counts each use beyond the first within that roster.

The generator chooses appearance first. Standard first names and surnames then use the player’s Light (1–3), Medium (4–5), or Dark (6–8) bucket plus Any Tone. Historical fictional in-game players supply the association evidence. Broad or sparse associations receive an Any Tone tag, and sparse or uncertain entries are flagged for review. DaQuan is explicitly Dark. The earlier surname cohort has no tone-5 records. The Latino and Polynesian pools keep their existing names and configured percentages, with Medium tags because their generated faces use tones 4 and 5.

First names also have a separate No Light rule. The requested exclusions include Andre, DeAndre, Malik, Tyrone, and Xavier. Capitalization, accents, apostrophes, hyphens, and spacing do not bypass it. A spelling group can gain the rule with at least 14 historical non-Light observations, including at least three in each of two generated cohorts, and no Light observations. Davon, DeShawn, Javon, Trevon, and Tyrese were reviewed separately and had non-Light observations in both cohorts. The rule can keep an Any Tone name available to Medium and Dark faces. The review export shows the existing tone tag, final Light eligibility, and the evidence for each exclusion.

Within each eligible Standard pool, national FBS counts still blend with nine hometown regions. Frequent names can repeat with a small penalty. Approved names absent from the sample remain rare, and full-name collisions are rejected. Both parts of a compound surname and all shared surnames for brothers use the same eligibility rule.

To collect and evaluate a new snapshot locally, create an `outputs` directory for the athlete-level file. Commit only the aggregate JSON.

```sh
python scripts/fetch-fbs-roster-names.py 2026 outputs/espn-2026-fbs-roster-snapshot.json
node scripts/build-fbs-name-frequencies.mjs outputs/espn-2026-fbs-roster-snapshot.json src/main/tools/rosterGenerator/data/fbs-name-frequencies.json
node scripts/benchmark-fbs-roster-names.mjs outputs/espn-2026-fbs-roster-snapshot.json 150 27901
node scripts/export-roster-name-tone-catalog.mjs > outputs/name-tone-classifications.csv
```

The benchmark samples each school’s observed hometown mix and draws fictional tone IDs from the Toolkit’s Standard appearance weights. Both seeds, 27901 and 93841, used 150 simulated 85-player rosters per school. Neither produced a cross-bucket mismatch or a duplicate full name. At seed 27901 the middle 80% had 3–9 repeated first-name slots, 2–7 repeated surname slots, 19–29 top-100 first names, and 14–24 top-100 surnames. The median surname repeat count matches the ESPN resample and is one below the requested target.

The No Light audit covers 5,134 first-name rows and 11,849 surname rows, including surname components. The added rule removes 54 first-name spellings from the Light pool that were previously eligible. The copied dynasty’s earlier LSU seed 2052026 produced 8 repeated first-name slots, 6 repeated surname slots, 26 top-100 first names, and 20 top-100 surnames. Twelve Standard rosters, twelve Big Sky rosters, and two combined-mix rosters gave 2,295 native Preview players including that LSU run. Of those, 904 had Light faces. Across the full batch there were zero tone mismatches or duplicate full names.
