import json
import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional
from models import (
    FriendInput,
    Preset,
    SavedMemberItem,
    SearchHistoryFriend,
    SearchHistoryItem,
    Station,
    TrackSegment,
    UserProfile,
)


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
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def ensure_user_tables() -> None:
    """Ensures auth/profile/saved_members/search_history tables exist cleanly on metro.db."""
    db_path = get_db_path()
    if not db_path.exists():
        return
    with get_connection() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                phone TEXT NOT NULL DEFAULT '',
                password_hash TEXT NOT NULL,
                home_station_id TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS saved_members (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                member_name TEXT NOT NULL,
                member_name_key TEXT NOT NULL,
                station_id TEXT NOT NULL,
                last_used_at TEXT NOT NULL,
                UNIQUE(user_id, member_name_key),
                FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
                FOREIGN KEY(station_id) REFERENCES stations(id)
            );

            CREATE TABLE IF NOT EXISTS search_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                friends_json TEXT NOT NULL,
                destination_station_id TEXT NOT NULL,
                destination_station_name TEXT NOT NULL,
                plan_title TEXT NOT NULL DEFAULT '',
                total_detour_min REAL NOT NULL DEFAULT 0.0,
                created_at TEXT NOT NULL,
                FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_saved_members_user ON saved_members(user_id, last_used_at DESC);
            CREATE INDEX IF NOT EXISTS idx_search_history_user ON search_history(user_id, created_at DESC);
            """
        )
        conn.commit()


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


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


def _row_to_user(row: sqlite3.Row) -> UserProfile:
    return UserProfile(
        id=int(row["id"]),
        name=row["name"],
        email=row["email"],
        phone=row["phone"] or "",
        home_station_id=row["home_station_id"] or "",
        created_at=row["created_at"],
    )


def get_user_by_email(email: str) -> Optional[dict]:
    ensure_user_tables()
    norm = email.strip().lower()
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM users WHERE LOWER(email) = ?", (norm,)).fetchone()
        return dict(row) if row else None


def get_user_by_id(user_id: int) -> Optional[dict]:
    ensure_user_tables()
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return dict(row) if row else None


def create_user(
    name: str, email: str, password_hash: str, phone: str = "", home_station_id: str = ""
) -> UserProfile:
    ensure_user_tables()
    now_iso = _utc_now_iso()
    norm_email = email.strip().lower()
    with get_connection() as conn:
        cur = conn.execute(
            """
            INSERT INTO users (name, email, phone, password_hash, home_station_id, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (name.strip(), norm_email, phone.strip(), password_hash, home_station_id.strip(), now_iso),
        )
        conn.commit()
        user_id = cur.lastrowid
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return _row_to_user(row)


def update_user_profile(
    user_id: int,
    name: Optional[str] = None,
    email: Optional[str] = None,
    phone: Optional[str] = None,
    home_station_id: Optional[str] = None,
    new_password_hash: Optional[str] = None,
) -> Optional[UserProfile]:
    ensure_user_tables()
    with get_connection() as conn:
        fields = []
        values: list = []
        if name is not None:
            fields.append("name = ?")
            values.append(name.strip())
        if email is not None:
            fields.append("email = ?")
            values.append(email.strip().lower())
        if phone is not None:
            fields.append("phone = ?")
            values.append(phone.strip())
        if home_station_id is not None:
            fields.append("home_station_id = ?")
            values.append(home_station_id.strip())
        if new_password_hash is not None:
            fields.append("password_hash = ?")
            values.append(new_password_hash)

        if fields:
            values.append(user_id)
            conn.execute(f"UPDATE users SET {', '.join(fields)} WHERE id = ?", values)
            conn.commit()

        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return _row_to_user(row) if row else None


def upsert_saved_member(user_id: int, member_name: str, station_id: str) -> None:
    ensure_user_tables()
    clean_name = member_name.strip()
    if not clean_name or not station_id:
        return
    name_key = clean_name.lower()
    now_iso = _utc_now_iso()
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO saved_members (user_id, member_name, member_name_key, station_id, last_used_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(user_id, member_name_key) DO UPDATE SET
                member_name = excluded.member_name,
                station_id = excluded.station_id,
                last_used_at = excluded.last_used_at
            """,
            (user_id, clean_name, name_key, station_id, now_iso),
        )
        conn.commit()


def get_saved_members(user_id: int) -> List[SavedMemberItem]:
    ensure_user_tables()
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT m.id, m.member_name, m.station_id, COALESCE(s.name, '') as station_name, m.last_used_at
            FROM saved_members m
            LEFT JOIN stations s ON s.id = m.station_id
            WHERE m.user_id = ?
            ORDER BY m.last_used_at DESC
            LIMIT 30
            """,
            (user_id,),
        ).fetchall()
        return [
            SavedMemberItem(
                id=int(r["id"]),
                member_name=r["member_name"],
                station_id=r["station_id"],
                station_name=r["station_name"] or r["station_id"],
                last_used_at=r["last_used_at"],
            )
            for r in rows
        ]


def delete_saved_member(user_id: int, member_id: int) -> bool:
    ensure_user_tables()
    with get_connection() as conn:
        cur = conn.execute(
            "DELETE FROM saved_members WHERE id = ? AND user_id = ?",
            (member_id, user_id),
        )
        conn.commit()
        return cur.rowcount > 0


def add_search_history(
    user_id: int,
    friends: List[SearchHistoryFriend],
    destination_station_id: str,
    destination_station_name: str,
    plan_title: str = "",
    total_detour_min: float = 0.0,
) -> SearchHistoryItem:
    ensure_user_tables()
    now_iso = _utc_now_iso()
    friends_payload = json.dumps([f.model_dump() for f in friends])

    with get_connection() as conn:
        # Avoid duplicate consecutive entry if user clicks same route twice in a row
        latest = conn.execute(
            "SELECT id, friends_json, destination_station_id FROM search_history WHERE user_id = ? ORDER BY id DESC LIMIT 1",
            (user_id,),
        ).fetchone()
        if latest and latest["friends_json"] == friends_payload and latest["destination_station_id"] == destination_station_id:
            conn.execute(
                "UPDATE search_history SET plan_title = ?, total_detour_min = ?, created_at = ? WHERE id = ?",
                (plan_title, total_detour_min, now_iso, latest["id"]),
            )
            item_id = int(latest["id"])
        else:
            cur = conn.execute(
                """
                INSERT INTO search_history (
                    user_id, friends_json, destination_station_id,
                    destination_station_name, plan_title, total_detour_min, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    user_id,
                    friends_payload,
                    destination_station_id,
                    destination_station_name,
                    plan_title,
                    total_detour_min,
                    now_iso,
                ),
            )
            item_id = int(cur.lastrowid)
        conn.commit()

    return SearchHistoryItem(
        id=item_id,
        friends=friends,
        destination_station_id=destination_station_id,
        destination_station_name=destination_station_name,
        plan_title=plan_title,
        total_detour_min=total_detour_min,
        created_at=now_iso,
    )


def get_search_history(user_id: int) -> List[SearchHistoryItem]:
    ensure_user_tables()
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT id, friends_json, destination_station_id, destination_station_name,
                   plan_title, total_detour_min, created_at
            FROM search_history
            WHERE user_id = ?
            ORDER BY id DESC
            LIMIT 40
            """,
            (user_id,),
        ).fetchall()
        items: List[SearchHistoryItem] = []
        for r in rows:
            f_raw = json.loads(r["friends_json"])
            items.append(
                SearchHistoryItem(
                    id=int(r["id"]),
                    friends=[SearchHistoryFriend(**x) for x in f_raw],
                    destination_station_id=r["destination_station_id"],
                    destination_station_name=r["destination_station_name"],
                    plan_title=r["plan_title"] or "",
                    total_detour_min=float(r["total_detour_min"] or 0.0),
                    created_at=r["created_at"],
                )
            )
        return items


def delete_search_history_item(user_id: int, item_id: int) -> bool:
    ensure_user_tables()
    with get_connection() as conn:
        cur = conn.execute(
            "DELETE FROM search_history WHERE id = ? AND user_id = ?",
            (item_id, user_id),
        )
        conn.commit()
        return cur.rowcount > 0


def clear_search_history(user_id: int) -> None:
    ensure_user_tables()
    with get_connection() as conn:
        conn.execute("DELETE FROM search_history WHERE user_id = ?", (user_id,))
        conn.commit()
