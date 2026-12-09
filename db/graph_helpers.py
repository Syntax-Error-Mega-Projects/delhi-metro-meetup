"""
Graph and Database Helper Functions for Delhi Metro Network.
Provides clean query interfaces for retrieving stations, edges, network adjacency graph, and presets.
"""

import sqlite3
import json
from pathlib import Path
from typing import Dict, List, Optional, Any

# Path to SQLite Database file
DEFAULT_DB_PATH = Path(__file__).parent.resolve() / "metro.db"


def get_db_connection(db_path: Optional[Path] = None) -> sqlite3.Connection:
    """Returns a SQLite connection with Row factory enabled."""
    target_path = db_path or DEFAULT_DB_PATH
    if not target_path.exists():
        raise FileNotFoundError(f"Database file not found at {target_path}. Run init_db.py first.")
    conn = sqlite3.connect(target_path)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def fetch_all_stations(conn: Optional[sqlite3.Connection] = None) -> List[Dict[str, Any]]:
    """Retrieves all stations from database."""
    close_conn = False
    if conn is None:
        conn = get_db_connection()
        close_conn = True

    try:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT id, name, line, line_code, is_interchange, latitude, longitude,
                   map_x, map_y, is_under_construction, label_pos
            FROM stations
            ORDER BY name ASC;
        """)
        rows = cursor.fetchall()
        return [
            {
                "id": r["id"],
                "name": r["name"],
                "line": r["line"],
                "line_code": r["line_code"],
                "is_interchange": bool(r["is_interchange"]),
                "latitude": r["latitude"],
                "longitude": r["longitude"],
                "map_x": r["map_x"],
                "map_y": r["map_y"],
                "is_under_construction": bool(r["is_under_construction"]),
                "label_pos": r["label_pos"],
            }
            for r in rows
        ]
    finally:
        if close_conn:
            conn.close()


def fetch_station_by_id(station_id: str, conn: Optional[sqlite3.Connection] = None) -> Optional[Dict[str, Any]]:
    """Retrieves a single station by its ID."""
    close_conn = False
    if conn is None:
        conn = get_db_connection()
        close_conn = True

    try:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT id, name, line, line_code, is_interchange, latitude, longitude,
                   map_x, map_y, is_under_construction, label_pos
            FROM stations
            WHERE id = ?;
        """, (station_id,))
        r = cursor.fetchone()
        if not r:
            return None
        return {
            "id": r["id"],
            "name": r["name"],
            "line": r["line"],
            "line_code": r["line_code"],
            "is_interchange": bool(r["is_interchange"]),
            "latitude": r["latitude"],
            "longitude": r["longitude"],
            "map_x": r["map_x"],
            "map_y": r["map_y"],
            "is_under_construction": bool(r["is_under_construction"]),
            "label_pos": r["label_pos"],
        }
    finally:
        if close_conn:
            conn.close()


def fetch_all_edges(conn: Optional[sqlite3.Connection] = None) -> List[Dict[str, Any]]:
    """Retrieves all directed edges from database."""
    close_conn = False
    if conn is None:
        conn = get_db_connection()
        close_conn = True

    try:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT id, source_station_id, target_station_id, line, travel_time_min, distance_km,
                   is_under_construction
            FROM edges;
        """)
        rows = cursor.fetchall()
        return [
            {
                "id": r["id"],
                "source_station_id": r["source_station_id"],
                "target_station_id": r["target_station_id"],
                "line": r["line"],
                "travel_time_min": r["travel_time_min"],
                "distance_km": r["distance_km"],
                "is_under_construction": bool(r["is_under_construction"]),
            }
            for r in rows
        ]
    finally:
        if close_conn:
            conn.close()


def fetch_all_presets(conn: Optional[sqlite3.Connection] = None) -> List[Dict[str, Any]]:
    """Retrieves presets with friends_json parsed into python objects."""
    close_conn = False
    if conn is None:
        conn = get_db_connection()
        close_conn = True

    try:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT id, name, description, friends_json, destination_station_id
            FROM presets;
        """)
        rows = cursor.fetchall()
        return [
            {
                "id": r["id"],
                "name": r["name"],
                "description": r["description"],
                "friends": json.loads(r["friends_json"]),
                "destination_station_id": r["destination_station_id"],
            }
            for r in rows
        ]
    finally:
        if close_conn:
            conn.close()


def fetch_preset_by_id(preset_id: str, conn: Optional[sqlite3.Connection] = None) -> Optional[Dict[str, Any]]:
    """Retrieves a single preset by ID."""
    close_conn = False
    if conn is None:
        conn = get_db_connection()
        close_conn = True

    try:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT id, name, description, friends_json, destination_station_id
            FROM presets
            WHERE id = ?;
        """, (preset_id,))
        r = cursor.fetchone()
        if not r:
            return None
        return {
            "id": r["id"],
            "name": r["name"],
            "description": r["description"],
            "friends": json.loads(r["friends_json"]),
            "destination_station_id": r["destination_station_id"],
        }
    finally:
        if close_conn:
            conn.close()


def build_network_graph(conn: Optional[sqlite3.Connection] = None) -> Dict[str, Dict[str, List[Dict[str, Any]]]]:
    """
    Constructs an adjacency dictionary for routing algorithms.
    Format:
    {
      "SOURCE_STATION_ID": {
         "TARGET_STATION_ID": [
            {"line": "Yellow Line", "travel_time_min": 2.5, "distance_km": 1.6}
         ]
      }
    }
    """
    edges = fetch_all_edges(conn)
    graph: Dict[str, Dict[str, List[Dict[str, Any]]]] = {}

    for edge in edges:
        src = edge["source_station_id"]
        tgt = edge["target_station_id"]

        if src not in graph:
            graph[src] = {}
        if tgt not in graph[src]:
            graph[src][tgt] = []

        graph[src][tgt].append({
            "line": edge["line"],
            "travel_time_min": edge["travel_time_min"],
            "distance_km": edge["distance_km"]
        })

    return graph


def get_station_lines_map(conn: Optional[sqlite3.Connection] = None) -> Dict[str, List[str]]:
    """
    Returns a mapping of station ID to all unique lines serving that station.
    """
    edges = fetch_all_edges(conn)
    lines_map: Dict[str, set] = {}

    for edge in edges:
        src = edge["source_station_id"]
        line = edge["line"]
        if src not in lines_map:
            lines_map[src] = set()
        lines_map[src].add(line)

    return {station_id: sorted(list(lines)) for station_id, lines in lines_map.items()}
