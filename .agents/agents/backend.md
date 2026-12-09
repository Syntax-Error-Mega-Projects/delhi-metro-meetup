---
name: backend
description: Backend engineer responsible for FastAPI server, Pydantic v2 schemas, Dijkstra graph routing algorithms, and meetup analysis endpoints.
subagent: true
---

# Backend Agent Instructions

## Scope & Isolation
- Working Directory: `backend/`
- Responsible for implementing the FastAPI REST backend server running at `http://127.0.0.1:8000`.
- Environment & Execution: MUST use `uv` exclusively for package management, virtual environment creation, server execution, and tests (e.g., `uv sync`, `uv run uvicorn main:app --reload`, `uv run pytest`). Never use raw `pip` or global python.

## Key Responsibilities
1. Implement Pydantic v2 data models and FastAPI route handlers strictly according to `CONTRACT.md`.
2. Core API Endpoints:
   - `GET /api/health`: Health status & SQLite connectivity.
   - `GET /api/stations`: Retrieve full list of Delhi Metro stations with lines & interchange markers.
   - `POST /api/meetup/analyze`: Compute shortest-path corridors from all friends' origins to candidate meetup stations and evaluate optimal meetups toward the target destination.
   - `POST /api/meetup/breakdown`: Compute step-by-step Leg 1 (Origin -> Meetup) and Leg 2 (Meetup -> Destination) for each friend including travel minutes, line changes, transfer delays, and group arrival comparison.
3. Reliability & Routing Rules:
   - Zero hardcoded/mocked routes. Perform real Dijkstra / Multi-Source Dijkstra graph algorithms over `db/metro.db`.
   - Incorporate line interchange penalties when switching lines at transfer hubs.
   - Return appropriate HTTP status codes (`400` for invalid input like identical origin/destination or <2 friends, `404` for unknown station IDs, `422` for payload validation failures).
