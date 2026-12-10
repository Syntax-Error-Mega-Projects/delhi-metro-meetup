import json
import os
import re
import secrets
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional
from models import (
    FriendInput,
    MeetupRoomMember,
    MeetupRoomState,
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
                username TEXT NOT NULL DEFAULT '',
                email TEXT NOT NULL DEFAULT '',
                phone TEXT NOT NULL DEFAULT '',
                email_verified BOOLEAN NOT NULL DEFAULT 0,
                phone_verified BOOLEAN NOT NULL DEFAULT 0,
                password_hash TEXT NOT NULL,
                home_station_id TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS otp_challenges (
                id TEXT PRIMARY KEY,
                purpose TEXT NOT NULL,
                email TEXT NOT NULL,
                phone TEXT NOT NULL,
                email_code_hash TEXT NOT NULL,
                phone_code_hash TEXT NOT NULL,
                attempts INTEGER NOT NULL DEFAULT 0,
                expires_at INTEGER NOT NULL,
                verified_at TEXT NOT NULL DEFAULT '',
                consumed_at TEXT NOT NULL DEFAULT '',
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

            CREATE TABLE IF NOT EXISTS meetup_rooms (
                room_code TEXT PRIMARY KEY,
                host_name TEXT NOT NULL DEFAULT 'Host',
                destination_station_id TEXT NOT NULL DEFAULT '',
                start_time TEXT NOT NULL DEFAULT '',
                time_mode TEXT NOT NULL DEFAULT 'depart',
                target_arrival_time TEXT NOT NULL DEFAULT '',
                include_under_construction BOOLEAN NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS meetup_room_members (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                room_code TEXT NOT NULL,
                client_id TEXT NOT NULL,
                member_name TEXT NOT NULL,
                origin_station_id TEXT NOT NULL DEFAULT '',
                reach_buffer_min INTEGER NOT NULL DEFAULT 0,
                status TEXT NOT NULL DEFAULT 'planning',
                latitude REAL,
                longitude REAL,
                nearest_station_id TEXT NOT NULL DEFAULT '',
                nearest_station_distance_km REAL,
                location_updated_at TEXT NOT NULL DEFAULT '',
                updated_at TEXT NOT NULL,
                UNIQUE(room_code, client_id),
                FOREIGN KEY(room_code) REFERENCES meetup_rooms(room_code) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_meetup_room_members_room ON meetup_room_members(room_code, id);
            """
        )
        # Upgrade legacy users/room tables cleanly if new columns are absent
        existing_cols = {r["name"] for r in conn.execute("PRAGMA table_info(users)").fetchall()}
        if "username" not in existing_cols:
            conn.execute("ALTER TABLE users ADD COLUMN username TEXT NOT NULL DEFAULT ''")
        if "email_verified" not in existing_cols:
            conn.execute("ALTER TABLE users ADD COLUMN email_verified BOOLEAN NOT NULL DEFAULT 0")
        if "phone_verified" not in existing_cols:
            conn.execute("ALTER TABLE users ADD COLUMN phone_verified BOOLEAN NOT NULL DEFAULT 0")
        conn.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower ON users (LOWER(username)) WHERE username <> ''"
        )

        room_cols = {r["name"] for r in conn.execute("PRAGMA table_info(meetup_rooms)").fetchall()}
        if "time_mode" not in room_cols:
            conn.execute("ALTER TABLE meetup_rooms ADD COLUMN time_mode TEXT NOT NULL DEFAULT 'depart'")
        if "target_arrival_time" not in room_cols:
            conn.execute("ALTER TABLE meetup_rooms ADD COLUMN target_arrival_time TEXT NOT NULL DEFAULT ''")

        rm_cols = {r["name"] for r in conn.execute("PRAGMA table_info(meetup_room_members)").fetchall()}
        if "latitude" not in rm_cols:
            conn.execute("ALTER TABLE meetup_room_members ADD COLUMN latitude REAL")
        if "longitude" not in rm_cols:
            conn.execute("ALTER TABLE meetup_room_members ADD COLUMN longitude REAL")
        if "nearest_station_id" not in rm_cols:
            conn.execute("ALTER TABLE meetup_room_members ADD COLUMN nearest_station_id TEXT NOT NULL DEFAULT ''")
        if "nearest_station_distance_km" not in rm_cols:
            conn.execute("ALTER TABLE meetup_room_members ADD COLUMN nearest_station_distance_km REAL")
        if "location_updated_at" not in rm_cols:
            conn.execute("ALTER TABLE meetup_room_members ADD COLUMN location_updated_at TEXT NOT NULL DEFAULT ''")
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
    keys = row.keys()
    username_val = row["username"] if "username" in keys and row["username"] else row["name"]
    return UserProfile(
        id=int(row["id"]),
        name=row["name"],
        username=username_val,
        home_station_id=row["home_station_id"] or "",
        created_at=row["created_at"],
    )


def _normalize_username_key(username: str) -> str:
    return re.sub(r"\s+", " ", (username or "").strip()).lower()


def get_user_by_username(username: str) -> Optional[dict]:
    ensure_user_tables()
    norm = _normalize_username_key(username)
    if not norm:
        return None
    with get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM users WHERE LOWER(username) = ? OR (username = '' AND LOWER(name) = ?)",
            (norm, norm),
        ).fetchone()
        return dict(row) if row else None


def get_user_by_id(user_id: int) -> Optional[dict]:
    ensure_user_tables()
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return dict(row) if row else None


def create_otp_challenge(
    challenge_id: str,
    purpose: str,
    email: str,
    phone: str,
    email_code_hash: str,
    phone_code_hash: str,
    expires_at: int,
) -> None:
    ensure_user_tables()
    now_iso = _utc_now_iso()
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO otp_challenges (
                id, purpose, email, phone, email_code_hash, phone_code_hash,
                attempts, expires_at, verified_at, consumed_at, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, 0, ?, '', '', ?)
            """,
            (challenge_id, purpose, email.strip().lower(), phone.strip(), email_code_hash, phone_code_hash, expires_at, now_iso),
        )
        conn.commit()


def get_otp_challenge(challenge_id: str) -> Optional[dict]:
    ensure_user_tables()
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM otp_challenges WHERE id = ?", (challenge_id,)).fetchone()
        return dict(row) if row else None


def increment_otp_attempts(challenge_id: str) -> int:
    ensure_user_tables()
    with get_connection() as conn:
        conn.execute("UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = ?", (challenge_id,))
        conn.commit()
        row = conn.execute("SELECT attempts FROM otp_challenges WHERE id = ?", (challenge_id,)).fetchone()
        return int(row["attempts"]) if row else 0


def mark_otp_challenge_verified(challenge_id: str) -> None:
    ensure_user_tables()
    now_iso = _utc_now_iso()
    with get_connection() as conn:
        conn.execute("UPDATE otp_challenges SET verified_at = ? WHERE id = ?", (now_iso, challenge_id))
        conn.commit()


def consume_otp_challenge(challenge_id: str) -> bool:
    ensure_user_tables()
    now_iso = _utc_now_iso()
    with get_connection() as conn:
        cur = conn.execute(
            "UPDATE otp_challenges SET consumed_at = ? WHERE id = ? AND verified_at != '' AND consumed_at = ''",
            (now_iso, challenge_id),
        )
        conn.commit()
        return cur.rowcount > 0


def create_user(
    username: str,
    password_hash: str,
    home_station_id: str = "",
    name: Optional[str] = None,
) -> UserProfile:
    ensure_user_tables()
    now_iso = _utc_now_iso()
    display = re.sub(r"\s+", " ", (name or username).strip())
    norm_username = _normalize_username_key(username)
    # Populate a unique synthetic internal email so legacy SQLite UNIQUE(email) constraints never conflict.
    synthetic_email = f"u_{secrets.token_hex(12)}@metro.local"
    with get_connection() as conn:
        cur = conn.execute(
            """
            INSERT INTO users (
                name, username, email, phone, email_verified, phone_verified,
                password_hash, home_station_id, created_at
            )
            VALUES (?, ?, ?, '', 1, 0, ?, ?, ?)
            """,
            (
                display,
                norm_username,
                synthetic_email,
                password_hash,
                home_station_id.strip(),
                now_iso,
            ),
        )
        conn.commit()
        user_id = cur.lastrowid
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return _row_to_user(row)


def update_user_profile(
    user_id: int,
    name: Optional[str] = None,
    username: Optional[str] = None,
    home_station_id: Optional[str] = None,
    new_password_hash: Optional[str] = None,
) -> Optional[UserProfile]:
    ensure_user_tables()
    with get_connection() as conn:
        fields = []
        values: list = []
        if username is not None:
            fields.append("username = ?")
            values.append(_normalize_username_key(username))
            if name is None:
                fields.append("name = ?")
                values.append(re.sub(r"\s+", " ", username.strip()))
        if name is not None:
            fields.append("name = ?")
            values.append(name.strip())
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


def _generate_room_code() -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    return "".join(alphabet[secrets.randbelow(len(alphabet))] for _ in range(6))


def _normalize_room_code(raw: str) -> str:
    return re.sub(r"[^A-Z0-9]", "", (raw or "").upper())


def get_meetup_room(room_code: str) -> Optional[MeetupRoomState]:
    ensure_user_tables()
    code = _normalize_room_code(room_code)
    if not code:
        return None
    with get_connection() as conn:
        room = conn.execute("SELECT * FROM meetup_rooms WHERE room_code = ?", (code,)).fetchone()
        if not room:
            return None
        rows = conn.execute(
            "SELECT * FROM meetup_room_members WHERE room_code = ? ORDER BY id ASC",
            (code,),
        ).fetchall()
        members = [
            MeetupRoomMember(
                id=int(r["id"]),
                room_code=r["room_code"],
                client_id=r["client_id"],
                member_name=r["member_name"],
                origin_station_id=r["origin_station_id"] or "",
                reach_buffer_min=int(r["reach_buffer_min"] or 0),
                status=r["status"] or "planning",
                latitude=r["latitude"] if "latitude" in r.keys() else None,
                longitude=r["longitude"] if "longitude" in r.keys() else None,
                nearest_station_id=r["nearest_station_id"] or "" if "nearest_station_id" in r.keys() else "",
                nearest_station_distance_km=r["nearest_station_distance_km"] if "nearest_station_distance_km" in r.keys() else None,
                location_updated_at=r["location_updated_at"] or "" if "location_updated_at" in r.keys() else "",
                updated_at=r["updated_at"],
            )
            for r in rows
        ]
        room_keys = room.keys()
        return MeetupRoomState(
            room_code=room["room_code"],
            host_name=room["host_name"],
            destination_station_id=room["destination_station_id"] or "",
            start_time=room["start_time"] or "",
            time_mode=room["time_mode"] if "time_mode" in room_keys and room["time_mode"] else "depart",
            target_arrival_time=room["target_arrival_time"] if "target_arrival_time" in room_keys else "",
            include_under_construction=bool(room["include_under_construction"]),
            created_at=room["created_at"],
            updated_at=room["updated_at"],
            members=members,
        )


def create_meetup_room(
    host_name: str,
    client_id: str,
    origin_station_id: str = "",
    reach_buffer_min: int = 0,
    destination_station_id: str = "",
    start_time: str = "",
    time_mode: str = "depart",
    target_arrival_time: str = "",
    include_under_construction: bool = False,
    latitude: Optional[float] = None,
    longitude: Optional[float] = None,
    nearest_station_id: str = "",
    nearest_station_distance_km: Optional[float] = None,
    initial_friends: Optional[List[FriendInput]] = None,
) -> MeetupRoomState:
    ensure_user_tables()
    now_iso = _utc_now_iso()
    code = _generate_room_code()
    clean_host = (host_name or "Host").strip() or "Host"
    clean_mode = "arrive" if time_mode == "arrive" else "depart"
    with get_connection() as conn:
        for _ in range(5):
            exists = conn.execute("SELECT 1 FROM meetup_rooms WHERE room_code = ?", (code,)).fetchone()
            if not exists:
                break
            code = _generate_room_code()
        conn.execute(
            """
            INSERT INTO meetup_rooms (
                room_code, host_name, destination_station_id, start_time,
                time_mode, target_arrival_time, include_under_construction, created_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                code,
                clean_host,
                destination_station_id.strip(),
                start_time.strip(),
                clean_mode,
                target_arrival_time.strip(),
                1 if include_under_construction else 0,
                now_iso,
                now_iso,
            ),
        )
        loc_iso = now_iso if (latitude is not None and longitude is not None) else ""
        if initial_friends:
            for idx, fr in enumerate(initial_friends):
                f_cid = client_id if idx == 0 else f"seed_{idx}_{secrets.token_hex(4)}"
                f_lat = latitude if idx == 0 else None
                f_lng = longitude if idx == 0 else None
                f_near = nearest_station_id if idx == 0 else ""
                f_dist = nearest_station_distance_km if idx == 0 else None
                f_loc_iso = loc_iso if idx == 0 else ""
                conn.execute(
                    """
                    INSERT INTO meetup_room_members (
                        room_code, client_id, member_name, origin_station_id,
                        reach_buffer_min, status, latitude, longitude,
                        nearest_station_id, nearest_station_distance_km, location_updated_at, updated_at
                    )
                    VALUES (?, ?, ?, ?, ?, 'planning', ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(room_code, client_id) DO UPDATE SET
                        member_name = excluded.member_name,
                        origin_station_id = excluded.origin_station_id,
                        reach_buffer_min = excluded.reach_buffer_min,
                        latitude = excluded.latitude,
                        longitude = excluded.longitude,
                        nearest_station_id = excluded.nearest_station_id,
                        nearest_station_distance_km = excluded.nearest_station_distance_km,
                        location_updated_at = excluded.location_updated_at,
                        updated_at = excluded.updated_at
                    """,
                    (
                        code,
                        f_cid,
                        (fr.name or f"Member {idx + 1}").strip(),
                        (fr.origin_station_id or "").strip(),
                        int(fr.reach_buffer_min or 0),
                        f_lat,
                        f_lng,
                        f_near.strip(),
                        f_dist,
                        f_loc_iso,
                        now_iso,
                    ),
                )
        elif clean_host:
            conn.execute(
                """
                INSERT INTO meetup_room_members (
                    room_code, client_id, member_name, origin_station_id,
                    reach_buffer_min, status, latitude, longitude,
                    nearest_station_id, nearest_station_distance_km, location_updated_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, 'planning', ?, ?, ?, ?, ?, ?)
                """,
                (
                    code,
                    client_id,
                    clean_host,
                    origin_station_id.strip(),
                    int(reach_buffer_min or 0),
                    latitude,
                    longitude,
                    nearest_station_id.strip(),
                    nearest_station_distance_km,
                    loc_iso,
                    now_iso,
                ),
            )
        conn.commit()
    return get_meetup_room(code)  # type: ignore


def update_meetup_room_settings(
    room_code: str,
    destination_station_id: Optional[str] = None,
    start_time: Optional[str] = None,
    time_mode: Optional[str] = None,
    target_arrival_time: Optional[str] = None,
    include_under_construction: Optional[bool] = None,
) -> Optional[MeetupRoomState]:
    ensure_user_tables()
    code = _normalize_room_code(room_code)
    now_iso = _utc_now_iso()
    with get_connection() as conn:
        room = conn.execute("SELECT 1 FROM meetup_rooms WHERE room_code = ?", (code,)).fetchone()
        if not room:
            return None
        fields = ["updated_at = ?"]
        values: list = [now_iso]
        if destination_station_id is not None:
            fields.append("destination_station_id = ?")
            values.append(destination_station_id.strip())
        if start_time is not None:
            fields.append("start_time = ?")
            values.append(start_time.strip())
        if time_mode is not None:
            fields.append("time_mode = ?")
            values.append("arrive" if time_mode == "arrive" else "depart")
        if target_arrival_time is not None:
            fields.append("target_arrival_time = ?")
            values.append(target_arrival_time.strip())
        if include_under_construction is not None:
            fields.append("include_under_construction = ?")
            values.append(1 if include_under_construction else 0)
        values.append(code)
        conn.execute(f"UPDATE meetup_rooms SET {', '.join(fields)} WHERE room_code = ?", values)
        conn.commit()
    return get_meetup_room(code)


def upsert_meetup_room_member(
    room_code: str,
    client_id: str,
    member_name: str,
    origin_station_id: str = "",
    reach_buffer_min: int = 0,
    status_val: str = "planning",
    latitude: Optional[float] = None,
    longitude: Optional[float] = None,
    nearest_station_id: str = "",
    nearest_station_distance_km: Optional[float] = None,
    location_updated_at: Optional[str] = None,
) -> Optional[MeetupRoomState]:
    ensure_user_tables()
    code = _normalize_room_code(room_code)
    now_iso = _utc_now_iso()
    loc_iso = location_updated_at or (now_iso if (latitude is not None and longitude is not None) else "")
    with get_connection() as conn:
        room = conn.execute("SELECT 1 FROM meetup_rooms WHERE room_code = ?", (code,)).fetchone()
        if not room:
            return None
        conn.execute(
            """
            INSERT INTO meetup_room_members (
                room_code, client_id, member_name, origin_station_id,
                reach_buffer_min, status, latitude, longitude,
                nearest_station_id, nearest_station_distance_km, location_updated_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(room_code, client_id) DO UPDATE SET
                member_name = excluded.member_name,
                origin_station_id = excluded.origin_station_id,
                reach_buffer_min = excluded.reach_buffer_min,
                status = excluded.status,
                latitude = COALESCE(excluded.latitude, meetup_room_members.latitude),
                longitude = COALESCE(excluded.longitude, meetup_room_members.longitude),
                nearest_station_id = CASE WHEN excluded.nearest_station_id <> '' THEN excluded.nearest_station_id ELSE meetup_room_members.nearest_station_id END,
                nearest_station_distance_km = COALESCE(excluded.nearest_station_distance_km, meetup_room_members.nearest_station_distance_km),
                location_updated_at = CASE WHEN excluded.location_updated_at <> '' THEN excluded.location_updated_at ELSE meetup_room_members.location_updated_at END,
                updated_at = excluded.updated_at
            """,
            (
                code,
                client_id.strip(),
                member_name.strip() or "Member",
                origin_station_id.strip(),
                int(max(0, min(120, reach_buffer_min))),
                (status_val or "planning").strip(),
                latitude,
                longitude,
                nearest_station_id.strip(),
                nearest_station_distance_km,
                loc_iso,
                now_iso,
            ),
        )
        conn.execute("UPDATE meetup_rooms SET updated_at = ? WHERE room_code = ?", (now_iso, code))
        conn.commit()
    return get_meetup_room(code)


def remove_meetup_room_member(room_code: str, client_id: str) -> Optional[MeetupRoomState]:
    ensure_user_tables()
    code = _normalize_room_code(room_code)
    now_iso = _utc_now_iso()
    with get_connection() as conn:
        room = conn.execute("SELECT 1 FROM meetup_rooms WHERE room_code = ?", (code,)).fetchone()
        if not room:
            return None
        conn.execute(
            "DELETE FROM meetup_room_members WHERE room_code = ? AND client_id = ?",
            (code, client_id.strip()),
        )
        conn.execute("UPDATE meetup_rooms SET updated_at = ? WHERE room_code = ?", (now_iso, code))
        conn.commit()
    return get_meetup_room(code)


def clear_search_history(user_id: int) -> None:
    ensure_user_tables()
    with get_connection() as conn:
        conn.execute("DELETE FROM search_history WHERE user_id = ?", (user_id,))
        conn.commit()
