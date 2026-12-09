# Delhi Metro Group Meetup & Route Planner - System Contract

This document defines the single source of truth for database schemas, API data structures (Pydantic v2 & TypeScript), endpoint specifications, line branding rules, and routing algorithm requirements.

---

## 1. Delhi Metro Branding & Line Configuration

### Line Colors & Codes
| Line Code | Line Name | Hex Color | Representative Key Stations |
|-----------|-----------|-----------|-----------------------------|
| `RED` | Red Line | `#E31E24` | Rithala, Netaji Subhash Place, Kashmere Gate, Welcome, Shaheed Sthal |
| `YELLOW` | Yellow Line | `#FDB913` | Samaypur Badli, Haiderpur Badli Mor, Azadpur, Kashmere Gate, Rajiv Chowk, Hauz Khas, Millennium City Centre Gurugram |
| `BLUE` | Blue Line | `#00A651` | Dwarka Sector 21, Uttam Nagar West, Rajouri Garden, Kirti Nagar, Rajiv Chowk, Mandi House, Yamuna Bank, Noida City Centre |
| `BLUE_BRANCH` | Blue Line Branch | `#00A651` | Yamuna Bank, Laxmi Nagar, Anand Vihar ISBT, Vaishali |
| `GREEN` | Green Line | `#008D36` | Brigadier Hoshiar Singh, Mundka, Inderlok, Kirti Nagar |
| `VIOLET` | Violet Line | `#92278F` | Kashmere Gate, Mandi House, Central Secretariat, Lajpat Nagar, Kalkaji Mandir, Raja Nahar Singh |
| `PINK` | Pink Line | `#ED008C` | Majlis Park, Azadpur, Netaji Subhash Place, Rajouri Garden, Dilli Haat INA, Lajpat Nagar, Anand Vihar ISBT, Welcome, Shiv Vihar |
| `MAGENTA` | Magenta Line | `#EE2E24` | Janakpuri West, Hauz Khas, Botanical Garden |
| `GREY` | Grey Line | `#808285` | Dwarka, Najafgarh, Dhansa Bus Stand |
| `ORANGE` | Airport Express | `#F58220` | New Delhi, Shivaji Stadium, DDU Marg, IGI Airport, Dwarka Sector 21 |
| `CYAN` | Rapid Metro Gurugram | `#00ADEF` | Sikanderpur, Cyber City, Sector 55-56 |

### Interchange Transfer Rules
- Transfers between different lines at interchange stations incur a fixed **Line Transfer Penalty** of **5.0 minutes** (representing walking between platforms & waiting for the next train).
- Direct travel along adjacent stations on the same line incurs the specified edge travel time (typically 1.5 to 3.0 minutes per leg).

---

## 2. Database Schema (`db/metro.db`)

### Table: `stations`
```sql
CREATE TABLE IF NOT EXISTS stations (
    id TEXT PRIMARY KEY,               -- e.g. "HAIDERPUR_BADLI_MOR", "RAJOURI_GARDEN"
    name TEXT NOT NULL,                 -- e.g. "Haiderpur Badli Mor", "Rajouri Garden"
    line TEXT NOT NULL,                 -- e.g. "Yellow Line"
    line_code TEXT NOT NULL,            -- e.g. "YELLOW"
    is_interchange BOOLEAN NOT NULL DEFAULT 0, -- 1 if station connects >=2 lines
    latitude REAL,
    longitude REAL
);
```

### Table: `edges`
```sql
CREATE TABLE IF NOT EXISTS edges (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_station_id TEXT NOT NULL,    -- Foreign key to stations.id
    target_station_id TEXT NOT NULL,    -- Foreign key to stations.id
    line TEXT NOT NULL,                 -- Line operating on this segment
    travel_time_min REAL NOT NULL,      -- Pure track travel time in minutes
    distance_km REAL,                   -- Segment distance in km
    FOREIGN KEY(source_station_id) REFERENCES stations(id),
    FOREIGN KEY(target_station_id) REFERENCES stations(id)
);
```

### Table: `presets`
```sql
CREATE TABLE IF NOT EXISTS presets (
    id TEXT PRIMARY KEY,                -- e.g. "NORTH_WEST_MEETUP"
    name TEXT NOT NULL,                 -- Display title
    description TEXT,                   -- Brief context description
    friends_json TEXT NOT NULL,         -- JSON array: [{"name": "Aman", "origin_station_id": "HAIDERPUR_BADLI_MOR"}, ...]
    destination_station_id TEXT NOT NULL -- Default destination station id (e.g. "NEW_DELHI")
);
```

---

## 3. Data Transfer Objects & Schemas

### Python (Pydantic v2) / TypeScript Definitions

#### `Station`
```typescript
interface Station {
  id: string;
  name: string;
  line: string;
  line_code: string;
  is_interchange: boolean;
  latitude?: number;
  longitude?: number;
}
```

#### `FriendInput`
```typescript
interface FriendInput {
  name: string;
  origin_station_id: string;
}
```

#### `MeetupOption`
```typescript
interface MeetupOption {
  meetup_station_id: string;
  meetup_station_name: string;
  is_interchange: boolean;
  lines: string[];
  total_group_travel_time_min: number; // Sum of Leg 1 times across all friends
  max_travel_time_min: number;         // Slowest friend's Leg 1 time
  min_travel_time_min: number;         // Fastest friend's Leg 1 time
  wait_time_spread_min: number;        // Difference: max_travel_time_min - min_travel_time_min
  score: number;                       // Balanced optimization score (lower is better)
}
```

#### `LegDetail`
```typescript
interface LegDetail {
  from_station_id: string;
  from_station_name: string;
  to_station_id: string;
  to_station_name: string;
  path_stations: Station[];
  lines_used: string[];
  travel_time_min: number;
  num_stations: number;
  interchanges: string[];              // Names of stations where line transfer occurred
}
```

#### `FriendLegBreakdown`
```typescript
interface FriendLegBreakdown {
  friend_name: string;
  origin_station_id: string;
  origin_station_name: string;
  leg1: LegDetail;                     // Origin -> Meetup Station
  leg2: LegDetail;                     // Meetup Station -> Destination Station
  total_travel_time_min: number;        // Leg1 + Leg2 travel time
  arrival_offset_min: number;          // Wait time at Meetup relative to first arriving friend
}
```

#### `GroupSummary`
```typescript
interface GroupSummary {
  meetup_station_id: string;
  meetup_station_name: string;
  destination_station_id: string;
  destination_station_name: string;
  total_group_travel_time_min: number;
  max_friend_leg1_time_min: number;
  min_friend_leg1_time_min: number;
  wait_time_spread_min: number;
  first_to_arrive_friend: string;
  last_to_arrive_friend: string;
}
```

#### `MeetupBreakdownResponse`
```typescript
interface MeetupBreakdownResponse {
  meetup_station: Station;
  destination_station: Station;
  group_summary: GroupSummary;
  friends_breakdown: FriendLegBreakdown[];
}
```

#### `Preset`
```typescript
interface Preset {
  id: string;
  name: string;
  description: string;
  friends: FriendInput[];
  destination_station_id: string;
}
```

---

## 4. API Endpoints Specification

### 1. `GET /api/health`
- **Response**: `200 OK`
  ```json
  {
    "status": "ok",
    "database": "connected",
    "station_count": 45
  }
  ```

### 2. `GET /api/stations`
- **Response**: `200 OK`
  ```json
  [
    {
      "id": "HAIDERPUR_BADLI_MOR",
      "name": "Haiderpur Badli Mor",
      "line": "Yellow Line",
      "line_code": "YELLOW",
      "is_interchange": false,
      "latitude": 28.7342,
      "longitude": 77.1511
    },
    ...
  ]
  ```

### 3. `GET /api/presets`
- **Response**: `200 OK`
  ```json
  [
    {
      "id": "PRESET_1",
      "name": "Weekend Meetup",
      "description": "Friends from Haiderpur, Uttam Nagar, and Hauz Khas going to New Delhi",
      "friends": [
        {"name": "Aman", "origin_station_id": "HAIDERPUR_BADLI_MOR"},
        {"name": "Priya", "origin_station_id": "UTTAM_NAGAR_WEST"},
        {"name": "Rohan", "origin_station_id": "HAUZ_KHAS"}
      ],
      "destination_station_id": "NEW_DELHI"
    }
  ]
  ```

### 4. `POST /api/meetup/analyze`
- **Request Payload**:
  ```json
  {
    "friends": [
      {"name": "Aman", "origin_station_id": "HAIDERPUR_BADLI_MOR"},
      {"name": "Priya", "origin_station_id": "UTTAM_NAGAR_WEST"},
      {"name": "Rohan", "origin_station_id": "HAUZ_KHAS"}
    ],
    "destination_station_id": "NEW_DELHI",
    "max_results": 5
  }
  ```
- **Response**: `200 OK`
  ```json
  [
    {
      "meetup_station_id": "RAJOURI_GARDEN",
      "meetup_station_name": "Rajouri Garden",
      "is_interchange": true,
      "lines": ["Blue Line", "Pink Line"],
      "total_group_travel_time_min": 78.5,
      "max_travel_time_min": 32.0,
      "min_travel_time_min": 21.5,
      "wait_time_spread_min": 10.5,
      "score": 45.2
    },
    ...
  ]
  ```
- **Error Responses**:
  - `400 Bad Request`: When `< 2` friends provided, or origin station matches destination station.
  - `404 Not Found`: When any provided station ID does not exist in the database.
  - `422 Unprocessable Entity`: Request body validation error.

### 5. `POST /api/meetup/breakdown`
- **Request Payload**:
  ```json
  {
    "friends": [
      {"name": "Aman", "origin_station_id": "HAIDERPUR_BADLI_MOR"},
      {"name": "Priya", "origin_station_id": "UTTAM_NAGAR_WEST"},
      {"name": "Rohan", "origin_station_id": "HAUZ_KHAS"}
    ],
    "destination_station_id": "NEW_DELHI",
    "selected_meetup_station_id": "RAJOURI_GARDEN"
  }
  ```
- **Response**: `200 OK` (Full `MeetupBreakdownResponse` detailing Leg 1 and Leg 2 for each friend).
- **Error Responses**: `400 Bad Request`, `404 Not Found`, `422 Unprocessable Entity`.

---

## 5. Routing Algorithm & Ranking Formula Rules

1. **Algorithm**: Standard or Multi-Source Dijkstra on the weighted Metro graph. Nodes = stations; Edges = segment travel time + line-change penalties.
2. **Candidate Selection**:
   - Evaluate all stations on the network as potential meetup hubs.
   - Filter to candidate stations that do not cause extreme backtrack loops (where total Leg 1 + Leg 2 exceeds 2.5× the direct origin-to-destination time).
   - If direct route paths don't overlap cleanly, evaluate interchange hub stations as fallbacks.
3. **Scoring Formula**:
   $$\text{Score} = \text{TotalGroupTravelTime} + (1.5 \times \text{WaitTimeSpread}) - (\text{InterchangeBonus if is\_interchange else } 0)$$
   *(Lower score is better; gives extra weight to minimizing wait time spread so friends arrive at nearly the same time).*
4. **Reliability Mandate**:
   - Zero hardcoded routes. All shortest path queries and breakdown steps must be dynamically computed against SQLite graph edges.
   - All Python invocations **MUST** use `uv`.
