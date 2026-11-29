"""Build the verified nearest-city index without altering the input files."""

import argparse
import csv
import gzip
import hashlib
import io
import json
import math
import re
import unicodedata
import zipfile
from collections import Counter, defaultdict
from pathlib import Path


STATES = dict(zip(
    ("Alabama Alaska Arizona Arkansas California Colorado Connecticut Delaware DistrictOfColumbia Florida "
     "Georgia Hawaii Idaho Illinois Indiana Iowa Kansas Kentucky Louisiana Maine Maryland Massachusetts "
     "Michigan Minnesota Mississippi Missouri Montana Nebraska Nevada NewHampshire NewJersey NewMexico "
     "NewYork NorthCarolina NorthDakota Ohio Oklahoma Oregon Pennsylvania RhodeIsland SouthCarolina "
     "SouthDakota Tennessee Texas Utah Vermont Virginia Washington WestVirginia Wisconsin Wyoming").split(),
    ("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH "
     "NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY").split(),
))
LOCALITIES = {
    # Neighborhoods absent from the Census place list. The repair audit
    # verified these against official neighborhood records or stock observations.
    ("NewYork", "Saint Albans"): "New York",
    ("Massachusetts", "Dorchester"): "Boston",
    ("NewYork", "Staten Island"): "Brooklyn",
}


def normalize(value):
    text = unicodedata.normalize("NFKD", value).lower()
    text = re.sub(r"\bst\.?\s+", "saint ", text)
    return "".join(char for char in text if char.isalnum())


def coordinates(path):
    with zipfile.ZipFile(path) as zipped:
        filename = next(name for name in zipped.namelist() if name.endswith(".txt"))
        rows = csv.DictReader(io.StringIO(zipped.read(filename).decode("utf-8-sig")), delimiter="|")
        index = defaultdict(list)
        for row in rows:
            name = re.sub(
                r" (city and borough|unified government|metropolitan government|municipality|municipio|"
                r"city|town|village|borough|CDP|CCD|UT|plantation|township)$", "", row["NAME"], flags=re.I
            )
            index[row["USPS"], normalize(name)].append((float(row["INTPTLAT"]), float(row["INTPTLONG"])))
        return index


def distance_key(point, city):
    lat, lon = map(math.radians, point)
    city_lat, city_lon = math.radians(city["Latitude"]), math.radians(city["Longitude"])
    return (math.sin((lat - city_lat) / 2) ** 2
            + math.cos(lat) * math.cos(city_lat) * math.sin((lon - city_lon) / 2) ** 2)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for field in ("catalog", "city-map", "census-places", "census-subdivisions", "observations", "output"):
        parser.add_argument("--" + field, type=Path, required=True)
    files = parser.parse_args()
    stock = json.loads(files.city_map.read_text(encoding="utf-8"))["cities"]
    stock = [city for city in stock if city["Name"].strip() and 0x80000000 <= (city.get("assetId") or 0) <= 0xFFFFFFFF]
    exact = defaultdict(list)
    for city in stock:
        exact[city["State"], normalize(city["Name"])].append(city["assetId"])
    by_id = {city["assetId"]: city for city in stock}
    domestic = [city for city in stock if city["State"] in STATES
                and math.isfinite(city["Latitude"]) and math.isfinite(city["Longitude"])
                and (city["Latitude"], city["Longitude"]) != (0, 0)]
    places = coordinates(files.census_places)
    subdivisions = coordinates(files.census_subdivisions)
    home_observations = json.loads(files.observations.read_text(encoding="utf-8"))
    observed = defaultdict(set)
    for town, state, asset in home_observations["towns"]:
        if asset in by_id:
            observed[state, normalize(town)].add(asset)
    with gzip.open(files.catalog, "rt", encoding="utf-8") as catalog_file:
        profiles = json.load(catalog_file)["profiles"]
    homes = {(p["home"]["state"], normalize(p["home"]["town"])) for p in profiles if p.get("home") and p["home"]["town"].strip()}
    reviewed = {(state, normalize(town)): exact[state, normalize(city)][0]
                for (state, town), city in LOCALITIES.items()}
    towns, methods = {}, Counter()
    for state, town in sorted(homes):
        home = (state, town)
        entry = None
        if len(exact[home]) == 1:
            methods["exact game city"] += 1
            continue
        if home in reviewed:
            entry = (reviewed[home], "reviewed locality")
        else:
            geo_key = (STATES.get(state), town)
            points = places.get(geo_key) or subdivisions.get(geo_key)
            if points:
                candidates = {min(domestic, key=lambda city: (distance_key(point, city), city["assetId"]))["assetId"]
                              for point in points}
                if len(candidates) == 1:
                    entry = (candidates.pop(), "Census place" if places.get(geo_key) else "Census subdivision")
            elif len(observed[home]) == 1:
                asset = next(iter(observed[home]))
                if by_id[asset]["State"] == state:
                    entry = (asset, "unambiguous stock observation")
        if entry:
            towns[normalize(state) + "|" + town] = list(entry)
            methods[entry[1]] += 1
        else:
            methods["unresolved"] += 1

    evidence = {
        "gameTuning": "Nov 19 stock City asset table, game head 4340124",
        "stockCityMapSha256": digest(files.city_map),
        "census": {
            "edition": 2025, "placesSha256": digest(files.census_places),
            "subdivisionsSha256": digest(files.census_subdivisions),
        },
        "observationSave": {"name": home_observations["source"], "sha256": home_observations["sha256"]},
        "selectionCounts": dict(methods),
    }
    cities = sorted([city["assetId"], city["Name"], city["State"], city["CITY_STATE"]] for city in stock)
    lines = ["{", '  "evidence": ' + json.dumps(evidence) + ",", '  "cities": [',
             ",\n".join("    " + json.dumps(city) for city in cities), "  ],", '  "towns": {',
             ",\n".join("    " + json.dumps(town) + ": " + json.dumps(entry) for town, entry in sorted(towns.items())),
             "  }", "}", ""]
    files.output.write_text("\n".join(lines), encoding="utf-8")
    print(json.dumps(evidence, indent=2))


if __name__ == "__main__":
    main()
