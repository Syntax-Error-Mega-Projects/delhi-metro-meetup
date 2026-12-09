import json
import os
import sqlite3
from pathlib import Path
from typing import Dict, List, Optional
from models import FriendInput, Preset, Station, TrackSegment


def get_db_path() -> Path:
    if os.environ.get("DB_PATH"):
        return Path(os.environ["DB_PATH"]).resolve()

    candidate1 = Path(__file__).resolve().parent.parent / "db" / "metro.db"
    if candidate1.exists():
        return candidate1

    candidate2 = Path.cwd() / "db" / "metro.db"
    if candidate2.exists():
        return candidate2

    return candidate1


def get_connection() -> sqlite3.Connection:
    db_path = get_db_path()
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    return conn


def get_health() -> tuple[str, str, int]:
    db_path = get_db_path()
    if not db_path.exists():
        return "ok", "disconnected", 0
    try:
        with get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT COUNT(*) as cnt FROM stations")
            row = cursor.fetchone()
            count = row["cnt"] if row else 0
            return "ok", "connected", count
    except Exception:
        return "ok", "disconnected", 0


def row_to_station(row: sqlite3.Row) -> Station:
    keys = row.keys()
    return Station(
        id=row["id"],
        name=row["name"],
        line=row["line"],
        line_code=row["line_code"],
        is_interchange=bool(row["is_interchange"]),
        latitude=row["latitude"] if row["latitude"] is not None else None,
        longitude=row["longitude"] if row["longitude"] is not None else None,
        map_x=row["map_x"] if "map_x" in keys and row["map_x"] is not None else None,
        map_y=row["map_y"] if "map_y" in keys and row["map_y"] is not None else None,
        is_under_construction=bool(row["is_under_construction"]) if "is_under_construction" in keys else False,
        label_pos=row["label_pos"] if "label_pos" in keys and row["label_pos"] else "N",
    )


def get_all_stations() -> List[Station]:
    db_path = get_db_path()
    if not db_path.exists():
        return []
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT id, name, line, line_code, is_interchange, latitude, longitude,
                   map_x, map_y, is_under_construction, label_pos
            FROM stations
            ORDER BY name ASC
            """
        )
        rows = cursor.fetchall()
        return [row_to_station(row) for row in rows]


def get_stations_map() -> Dict[str, Station]:
    stations = get_all_stations()
    return {s.id: s for s in stations}


def get_station_by_id(station_id: str) -> Optional[Station]:
    db_path = get_db_path()
    if not db_path.exists():
        return None
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT id, name, line, line_code, is_interchange, latitude, longitude,
                   map_x, map_y, is_under_construction, label_pos
            FROM stations
            WHERE id = ?
            """,
            (station_id,),
        )
        row = cursor.fetchone()
        if row:
            return row_to_station(row)
        return None


def get_all_edges() -> List[dict]:
    db_path = get_db_path()
    if not db_path.exists():
        return []
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT id, source_station_id, target_station_id, line,
                   travel_time_min, distance_km, is_under_construction
            FROM edges
            """
        )
        rows = cursor.fetchall()
        return [dict(row) for row in rows]


def get_unique_segments() -> List[TrackSegment]:
    db_path = get_db_path()
    if not db_path.exists():
        return []
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT source_station_id, target_station_id, line,
                   travel_time_min, distance_km, is_under_construction
            FROM edges
            WHERE id % 2 = 1
            """
        )
        rows = cursor.fetchall()
        return [
            TrackSegment(
                source_station_id=row["source_station_id"],
                target_station_id=row["target_station_id"],
                line=row["line"],
                travel_time_min=float(row["travel_time_min"]),
                distance_km=float(row["distance_km"]) if row["distance_km"] is not None else None,
                is_under_construction=bool(row["is_under_construction"]),
            )
            for row in rows
        ]


def get_all_presets() -> List[Preset]:
    db_path = get_db_path()
    if not db_path.exists():
        return []
    with get_connection() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT id, name, description, friends_json, destination_station_id FROM presets")
        rows = cursor.fetchall()
        presets = []
        for row in rows:
            friends_raw = json.loads(row["friends_json"])
            friends = [FriendInput(**f) for f in friends_raw]
            presets.append(
                Preset(
                    id=row["id"],
                    name=row["name"],
                    description=row["description"] or "",
                    friends=friends,
                    destination_station_id=row["destination_station_id"],
                )
            )
        return presets
