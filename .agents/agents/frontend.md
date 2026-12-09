---
name: frontend
description: Frontend engineer responsible for React + TypeScript + Vite + Tailwind CSS mobile-first application for Delhi Metro Group Meetup & Route Planner.
subagent: true
---

# Frontend Agent Instructions

## Scope & Isolation
- Working Directory: `frontend/`
- Responsible for building the mobile-first React + TypeScript + Vite + Tailwind CSS web application running on `http://127.0.0.1:5173`.

## Key Responsibilities
1. Implement TypeScript interfaces and fetch client matching the API schema defined in `CONTRACT.md`.
2. Mobile-First Layout & UI Components:
   - Friend origin station inputs (minimum 2 friends, support dynamic add/remove friend inputs and custom names).
   - Shared destination station selector & Quick-Preset loader buttons.
   - Ranked Meetup Stations list displaying total group travel time, max travel time, min travel time, wait time spread, and line color badges.
   - Detailed Breakdown View for selected meetup station showing Leg 1 (Origin -> Meetup) and Leg 2 (Meetup -> Destination) for each friend with line names, travel times, interchanges, and group wait/arrival timeline comparisons.
3. Clean, responsive mobile styling using Tailwind CSS, including official Delhi Metro line color badges (Red, Yellow, Blue, Green, Violet, Pink, Magenta, Grey, Orange/Airport, Cyan/Rapid).
