# Delhi-NCR Metro Group Meetup & Route Planner

A mobile-first interactive web application for coordinating group meetups across the entire **Delhi-NCR Metro, Rapid Metro, Aqua Line, Namo Bharat RRTS, Meerut Metro, and Phase-IV / Phase-V(A)** network (**355 stations**, **398 track segments**).

## Key Features

- **Always-Visible Clickable Delhi-NCR Map**: Interactive SVG schematic of the August 2026 Delhi-NCR Metro network with zoom/pan, search, line filters, and tap-to-add-member on every station.
- **Join En-Route Without U-Turns (`Join En-Route` Mode)**: Computes progressive convergence plans (e.g., *A & B meet at Rajouri Garden → C joins at Mayapuri*) using a destination-directed merge-tree solver, avoiding forced U-turns while synchronizing departure clock times.
- **Single Common Hub Mode**: Ranks optimal single meetup hubs across all lines minimizing group travel time and arrival wait spread.
- **Mobile-First Bottom Sheet & Live Route Rendering**: Full-viewport map on mobile with 3-snap bottom sheet (`Map`, `Peek`, `Full`), animated directional route ribbons for every member, and one-tap shareable group itinerary.
- **Zero-Backend GitHub Pages Compatibility**: Uses FastAPI + SQLite locally and seamlessly falls back to an identical client-side Dijkstra & progressive solver when hosted statically on GitHub Pages.

## Local Development

### 1. Initialize Database (`uv`)
```bash
cd db
uv run python init_db.py
uv run python verify_db.py
```

### 2. Run Backend API (`uv`)
```bash
cd backend
uv sync
uv run uvicorn main:app --reload
```
Runs at `http://127.0.0.1:8000`. Run tests via `uv run pytest -v`.

### 3. Run Frontend (`npm`)
```bash
cd frontend
npm install
npm run dev
```
Runs at `http://127.0.0.1:5173`.
