"""Fetch an ESPN FBS roster snapshot for offline name calibration.

Write the snapshot to a local evidence path. Roster Generator uses aggregate
counts. Real Players can build a separate name lookup with position tags.
The raw snapshot, athlete IDs and hometowns stay out of the app.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
import time
from urllib.error import URLError
from urllib.request import urlopen


BASE = "https://site.api.espn.com/apis"


def request(url):
    for attempt in range(4):
        try:
            with urlopen(url, timeout=25) as response:
                return json.load(response)
        except (URLError, TimeoutError):
            if attempt == 3:
                raise
            time.sleep(2 ** attempt)


def teams_from(group):
    for entry in group.get("standings", {}).get("entries", []):
        team = entry["team"]
        yield team["id"], team["displayName"]
    for child in group.get("children", []):
        yield from teams_from(child)


def players_from(roster):
    for group in roster["athletes"]:
        yield from group.get("items", [group])


def fetch(year, output, identity_fields=False):
    standings_url = f"{BASE}/v2/sports/football/college-football/standings?season={year}&group=80"
    roster_url = f"{BASE}/site/v2/sports/football/college-football/teams/{{id}}/roster?season={year}&limit=200"
    standings = request(standings_url)
    if standings["season"]["year"] != year:
        raise ValueError("The standings are for a different season.")
    teams = dict(teams_from(standings))
    if len(teams) < 100:
        raise ValueError("The FBS standings are missing conferences.")

    def get_roster(team):
        team_id, name = team
        roster = request(roster_url.format(id=team_id))
        if roster["season"]["year"] != year or roster["team"]["id"] != team_id:
            raise ValueError(f"Wrong team or season returned for {name}.")
        players = {}
        for athlete in players_from(roster):
            home = athlete.get("birthPlace") or {}
            players[athlete["id"]] = {
                "id": athlete["id"],
                "first": athlete.get("firstName", ""),
                "last": athlete.get("lastName", ""),
                "state": home.get("state", ""),
                "country": home.get("country", ""),
            }
            if identity_fields:
                players[athlete["id"]]["position"] = (athlete.get("position") or {}).get("abbreviation", "")
        if not players or len(players) >= 200:
            raise ValueError(f"Empty or truncated roster for {name}.")
        team_info = roster["team"]
        return {
            "id": team_id, "team": name, "players": list(players.values()),
            **({"school": team_info["location"], "abbreviation": team_info["abbreviation"]} if identity_fields else {}),
        }

    with ThreadPoolExecutor(max_workers=8) as pool:
        rosters = list(pool.map(get_roster, teams.items()))
    snapshot = {
        "season": year, "collectedAt": datetime.now(timezone.utc).isoformat(),
        "standingsUrl": standings_url, "rosterUrl": roster_url, "teams": rosters,
    }
    payload = (json.dumps(snapshot, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")
    output.write_bytes(payload)
    print(json.dumps({
        "teams": len(rosters),
        "rosterRows": sum(len(team["players"]) for team in rosters),
        "uniqueAthletes": len({player["id"] for team in rosters for player in team["players"]}),
        "sha256": sha256(payload).hexdigest(),
    }))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("year", type=int)
    parser.add_argument("output", type=Path)
    parser.add_argument("--identity-fields", action="store_true", help="Include school and position labels for the local Real Players verification build.")
    arguments = parser.parse_args()
    fetch(arguments.year, arguments.output, arguments.identity_fields)
