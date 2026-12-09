# Delhi Metro Group Meetup & Route Planner - Project Guidelines

## Project Purpose
A mobile-first web application enabling friends starting from different Delhi Metro stations (e.g. Haiderpur Badli Mor, Uttam Nagar West, Hauz Khas) to calculate optimal meetup stations along their routes toward a final destination (e.g. New Delhi), minimizing total travel time and wait time variance.

## Architectural Rules & Standards
1. **Contract First (`CONTRACT.md`)**:
   - All components, database schemas, Pydantic models, TypeScript interfaces, and API endpoints MUST strictly follow `CONTRACT.md`.
2. **Package & Environment Management**:
   - Python virtual environments, dependency resolution, database scripts, testing, and FastAPI runs **MUST** use `uv` exclusively (e.g. `uv run python ...`, `uv run uvicorn ...`, `uv sync`). Do NOT use system python or raw `pip`.
3. **Strict Directory Isolation**:
   - `db/`: SQLite database initialization (`metro.db`), graph data seeding, and dataset tools.
   - `backend/`: FastAPI + Pydantic v2 application, graph Dijkstra routing engine, REST endpoints on `http://127.0.0.1:8000`.
   - `frontend/`: Mobile-first React + TypeScript + Vite + Tailwind CSS app on `http://127.0.0.1:5173`.
4. **Real-Life Routing Engine**:
   - Zero hardcoded or mocked route responses. Shortest paths and optimal meetup stations must be dynamically computed using Dijkstra algorithm on the real network graph, accounting for line interchange penalties.
5. **API Error Handling & Status Codes**:
   - Return `400 Bad Request` for logical errors (e.g. fewer than 2 friends provided, invalid origin/destination combination).
   - Return `404 Not Found` when a station ID or route does not exist.
   - Return `422 Unprocessable Entity` for invalid Pydantic schema payloads.
