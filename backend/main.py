from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from typing import List

from models import (
    AnalyzeRequest,
    BreakdownRequest,
    HealthResponse,
    MeetupBreakdownResponse,
    MeetupOption,
    Preset,
    ProgressivePlan,
    ProgressivePlanRequest,
    Station,
    TrackSegment,
)
import database
from graph import (
    build_adj_graph,
    compute_meetup_breakdown,
    find_meetup_options,
    find_progressive_plans,
)


app = FastAPI(
    title="Delhi Metro Group Meetup & Route Planner API",
    description="Real Dijkstra shortest-path routing and meetup optimization engine for Delhi-NCR Metro network.",
    version="2.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health", response_model=HealthResponse)
def get_health():
    """Health check endpoint returning DB connectivity status and station count."""
    st_status, db_status, station_count = database.get_health()
    return HealthResponse(
        status=st_status,
        database=db_status,
        station_count=station_count,
    )


@app.get("/api/stations", response_model=List[Station])
def get_stations():
    """Returns list of all Delhi-NCR Metro & RRTS stations in the database."""
    return database.get_all_stations()


@app.get("/api/edges", response_model=List[TrackSegment])
def get_edges():
    """Returns unique bidirectional track segments for rendering the interactive network map."""
    return database.get_unique_segments()


@app.get("/api/presets", response_model=List[Preset])
def get_presets():
    """Returns list of pre-configured meetup scenarios and presets."""
    return database.get_all_presets()


@app.post("/api/meetup/analyze", response_model=List[MeetupOption])
def analyze_meetup(req: AnalyzeRequest):
    """Analyzes group meetup options across the metro network and returns ranked candidates."""
    if not req.friends or len(req.friends) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least 2 friends are required to analyze meetup options.",
        )

    stations_map = database.get_stations_map()
    if not stations_map:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Database stations table is empty or disconnected.",
        )

    if req.destination_station_id not in stations_map:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Destination station ID '{req.destination_station_id}' not found.",
        )

    for f in req.friends:
        if f.origin_station_id not in stations_map:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Origin station ID '{f.origin_station_id}' for friend '{f.name}' not found.",
            )
        if f.origin_station_id == req.destination_station_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Origin station for friend '{f.name}' cannot be identical to destination station.",
            )

    any_uc = (
        stations_map[req.destination_station_id].is_under_construction
        or any(stations_map[f.origin_station_id].is_under_construction for f in req.friends)
    )
    use_uc = True if any_uc else bool(req.include_under_construction)

    edges = database.get_all_edges()
    adj = build_adj_graph(edges, include_under_construction=use_uc)

    options = find_meetup_options(
        friends=req.friends,
        destination_station_id=req.destination_station_id,
        max_results=req.max_results,
        stations_map=stations_map,
        adj=adj,
        include_under_construction=use_uc,
    )

    return options


@app.post("/api/meetup/breakdown", response_model=MeetupBreakdownResponse)
def breakdown_meetup(req: BreakdownRequest):
    """Calculates detailed leg-by-leg routes (Leg 1 & Leg 2) and wait times for selected meetup station."""
    if not req.friends or len(req.friends) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least 2 friends are required for route breakdown.",
        )

    stations_map = database.get_stations_map()
    if not stations_map:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Database stations table is empty or disconnected.",
        )

    if req.destination_station_id not in stations_map:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Destination station ID '{req.destination_station_id}' not found.",
        )

    if req.selected_meetup_station_id not in stations_map:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Selected meetup station ID '{req.selected_meetup_station_id}' not found.",
        )

    for f in req.friends:
        if f.origin_station_id not in stations_map:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Origin station ID '{f.origin_station_id}' for friend '{f.name}' not found.",
            )
        if f.origin_station_id == req.destination_station_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Origin station for friend '{f.name}' cannot be identical to destination station.",
            )

    any_uc = (
        stations_map[req.destination_station_id].is_under_construction
        or stations_map[req.selected_meetup_station_id].is_under_construction
        or any(stations_map[f.origin_station_id].is_under_construction for f in req.friends)
    )
    use_uc = True if any_uc else bool(req.include_under_construction)

    edges = database.get_all_edges()
    adj = build_adj_graph(edges, include_under_construction=use_uc)

    try:
        breakdown_res = compute_meetup_breakdown(
            friends=req.friends,
            destination_station_id=req.destination_station_id,
            selected_meetup_station_id=req.selected_meetup_station_id,
            stations_map=stations_map,
            adj=adj,
        )
        return breakdown_res
    except ValueError as err:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(err),
        )


@app.post("/api/meetup/progressive", response_model=List[ProgressivePlan])
def plan_progressive_meetup(req: ProgressivePlanRequest):
    """
    Computes ranked Progressive En-Route Convergence Plans where friends can meet in subgroups
    along their natural paths toward destination (e.g. A & B meet at Rajouri Garden, C joins at Mayapuri)
    with zero forced U-turns.
    """
    if not req.friends or len(req.friends) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least 2 friends are required to plan a progressive meetup.",
        )

    stations_map = database.get_stations_map()
    if not stations_map:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Database stations table is empty or disconnected.",
        )

    if req.destination_station_id not in stations_map:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Destination station ID '{req.destination_station_id}' not found.",
        )

    for f in req.friends:
        if f.origin_station_id not in stations_map:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Origin station ID '{f.origin_station_id}' for friend '{f.name}' not found.",
            )
        if f.origin_station_id == req.destination_station_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Origin station for friend '{f.name}' cannot be identical to destination station.",
            )

    any_uc = (
        stations_map[req.destination_station_id].is_under_construction
        or any(stations_map[f.origin_station_id].is_under_construction for f in req.friends)
    )
    use_uc = True if any_uc else bool(req.include_under_construction)

    edges = database.get_all_edges()
    adj = build_adj_graph(edges, include_under_construction=use_uc)

    plans = find_progressive_plans(
        friends=req.friends,
        destination_station_id=req.destination_station_id,
        max_plans=req.max_plans,
        stations_map=stations_map,
        adj=adj,
        include_under_construction=use_uc,
    )
    if not plans:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No valid convergence plan found across the network.",
        )
    return plans
