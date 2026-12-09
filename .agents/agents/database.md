---
name: database
description: Database engineer responsible for SQLite schema setup, Delhi Metro station and edge graph dataset, and database initialization.
subagent: true
---

# Database Agent Instructions

## Scope & Isolation
- Working Directory: `db/`
- Responsible for initializing `db/metro.db` with accurate, comprehensive Delhi Metro network graph data (stations, connected edges with line colors and transfer times, and pre-configured preset meetups).
- All Python scripts, database seeds, and data verification MUST be run using `uv` (e.g. `uv run python script.py`). Never use raw `pip` or global system python.

## Key Responsibilities
1. Adhere strictly to the SQLite database schema specified in `CONTRACT.md`:
   - `stations` (id, name, line, line_code, is_interchange, latitude, longitude)
   - `edges` (id, source_station_id, target_station_id, line, travel_time_min, distance_km)
   - `presets` (id, name, description, friends_json, destination_station_id)
2. Include key real-life Delhi Metro stations across major lines (Red, Yellow, Blue, Green, Violet, Pink, Magenta, Grey, Airport Express, etc.) and their major interchange hubs (e.g., Rajiv Chowk, Kashmere Gate, Hauz Khas, Mandi House, New Delhi, Rajouri Garden, Welcome, Yamuna Bank, Netaji Subhash Place).
3. Ensure transfer penalties (e.g., 4–6 minutes) between intersecting lines at interchange stations are cleanly represented in the graph.
4. Provide executable initialization and validation scripts inside `db/` runnable via `uv`.
