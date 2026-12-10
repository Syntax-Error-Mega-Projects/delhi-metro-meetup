"""
Database Initialization Script for Delhi Metro Meetup & Route Planner.
Executes schema creation and seeds station, edge, and preset records into db/metro.db.
"""

import json
import os
import sqlite3
from pathlib import Path

BASE_DIR = Path(__file__).parent.resolve()
DB_PATH = BASE_DIR / "metro.db"
SCHEMA_PATH = BASE_DIR / "schema.sql"

from seed_data import STATIONS, RAW_SEGMENTS, PRESETS


def init_database():
    """Initializes schema and populates complete Delhi-NCR Metro dataset."""
    print(f"Connecting to SQLite database at: {DB_PATH}")

    if DB_PATH.exists():
        try:
            os.remove(DB_PATH)
            print("Removed existing metro.db file for fresh seed.")
        except PermissionError:
            print("metro.db is locked by another handle (e.g. sync/reader); rebuilding tables in-place.")

    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    cursor.execute("PRAGMA foreign_keys = OFF;")
    cursor.execute("DROP TABLE IF EXISTS presets;")
    cursor.execute("DROP TABLE IF EXISTS edges;")
    cursor.execute("DROP TABLE IF EXISTS stations;")
    cursor.execute("PRAGMA foreign_keys = ON;")

    with open(SCHEMA_PATH, "r", encoding="utf-8") as f:
        schema_sql = f.read()
    cursor.executescript(schema_sql)
    print("Applied database schema successfully.")

    station_tuples = [
        (
            s["id"],
            s["name"],
            s["line"],
            s["line_code"],
            1 if s["is_interchange"] else 0,
            s["latitude"],
            s["longitude"],
            s.get("map_x"),
            s.get("map_y"),
            1 if s.get("is_under_construction") else 0,
            s.get("label_pos", "N"),
        )
        for s in STATIONS
    ]
    cursor.executemany(
        """
        INSERT INTO stations (
            id, name, line, line_code, is_interchange,
            latitude, longitude, map_x, map_y, is_under_construction, label_pos
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
        """,
        station_tuples,
    )
    print(f"Seeded {len(station_tuples)} station records.")

    edge_tuples = []
    for seg in RAW_SEGMENTS:
        src, tgt, line_name, travel_time, dist = seg[:5]
        is_uc = 1 if (len(seg) > 5 and seg[5]) else 0
        edge_tuples.append((src, tgt, line_name, travel_time, dist, is_uc))
        edge_tuples.append((tgt, src, line_name, travel_time, dist, is_uc))

    cursor.executemany(
        """
        INSERT INTO edges (
            source_station_id, target_station_id, line,
            travel_time_min, distance_km, is_under_construction
        )
        VALUES (?, ?, ?, ?, ?, ?);
        """,
        edge_tuples,
    )
    print(f"Seeded {len(edge_tuples)} directed edge records (from {len(RAW_SEGMENTS)} bidirectional segments).")

    preset_tuples = [
        (
            p["id"],
            p["name"],
            p["description"],
            json.dumps(p["friends"]),
            p["destination_station_id"],
        )
        for p in PRESETS
    ]
    cursor.executemany(
        """
        INSERT INTO presets (id, name, description, friends_json, destination_station_id)
        VALUES (?, ?, ?, ?, ?);
        """,
        preset_tuples,
    )
    print(f"Seeded {len(preset_tuples)} preset records.")

    conn.commit()
    conn.close()

    # Keep offline/static frontend JSON synchronized with SQLite station & edge dataset
    frontend_json_path = BASE_DIR.parent / "frontend" / "src" / "data" / "metroData.json"
    if frontend_json_path.parent.exists():
        export_payload = {
            "stations": STATIONS,
            "edges": [
                {
                    "source_station_id": seg[0],
                    "target_station_id": seg[1],
                    "line": seg[2],
                    "travel_time_min": seg[3],
                    "distance_km": seg[4],
                    "is_under_construction": bool(len(seg) > 5 and seg[5]),
                }
                for seg in RAW_SEGMENTS
            ],
        }
        frontend_json_path.write_text(
            json.dumps(export_payload, separators=(",", ":"), ensure_ascii=False),
            encoding="utf-8",
        )
        print(f"Exported {len(STATIONS)} stations and {len(RAW_SEGMENTS)} edges to {frontend_json_path}")

    print("Database initialization completed successfully.")


if __name__ == "__main__":
    init_database()
