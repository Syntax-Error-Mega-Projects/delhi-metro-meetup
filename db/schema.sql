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
