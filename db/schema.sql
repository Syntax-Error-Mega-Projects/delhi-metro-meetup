-- Delhi Metro Database Schema
-- Follows CONTRACT.md specifications with schematic map & Ph-IV/V corridor metadata

CREATE TABLE IF NOT EXISTS stations (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    line TEXT NOT NULL,
    line_code TEXT NOT NULL,
    is_interchange BOOLEAN NOT NULL DEFAULT 0,
    latitude REAL,
    longitude REAL,
    map_x REAL,
    map_y REAL,
    is_under_construction BOOLEAN NOT NULL DEFAULT 0,
    label_pos TEXT NOT NULL DEFAULT 'N'
);

CREATE TABLE IF NOT EXISTS edges (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_station_id TEXT NOT NULL,
    target_station_id TEXT NOT NULL,
    line TEXT NOT NULL,
    travel_time_min REAL NOT NULL,
    distance_km REAL,
    is_under_construction BOOLEAN NOT NULL DEFAULT 0,
    FOREIGN KEY(source_station_id) REFERENCES stations(id),
    FOREIGN KEY(target_station_id) REFERENCES stations(id)
);

CREATE TABLE IF NOT EXISTS presets (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    friends_json TEXT NOT NULL,
    destination_station_id TEXT NOT NULL,
    FOREIGN KEY(destination_station_id) REFERENCES stations(id)
);

-- Performance Indexes for Graph Traversal
CREATE INDEX IF NOT EXISTS idx_edges_source ON edges(source_station_id);
CREATE INDEX IF NOT EXISTS idx_edges_target ON edges(target_station_id);
CREATE INDEX IF NOT EXISTS idx_stations_line_code ON stations(line_code);

-- User Accounts, Saved Members & Search History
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

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower
    ON users (LOWER(username))
    WHERE username <> '';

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

-- Live Collaborative Meetup Rooms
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
