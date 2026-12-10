from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
import re
from typing import List

from models import (
    AnalyzeRequest,
    AuthResponse,
    BreakdownRequest,
    CreateRoomRequest,
    HealthResponse,
    LoginRequest,
    MeetupBreakdownResponse,
    MeetupOption,
    MeetupRoomState,
    Preset,
    ProgressivePlan,
    ProgressivePlanRequest,
    RegisterRequest,
    SavedMemberItem,
    SavedMemberRequest,
    SearchHistoryCreate,
    SearchHistoryCreateResponse,
    SearchHistoryFriend,
    SearchHistoryItem,
    Station,
    SuggestDestinationsRequest,
    SuggestedDestinationOption,
    TrackSegment,
    UpdateProfileRequest,
    UpdateRoomSettingsRequest,
    UpsertRoomMemberRequest,
    UserProfile,
)
import auth
import database
from graph import (
    build_adj_graph,
    compute_meetup_breakdown,
    find_meetup_options,
    find_progressive_plans,
    suggest_destinations,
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


# =============================================================================
# Authentication, Profile, Previous Searches & Saved Members Endpoints
# =============================================================================

_USERNAME_RE = re.compile(r"^[a-zA-Z0-9._\- ]+$")


def _normalize_username(raw: str) -> tuple[str, str]:
    display = re.sub(r"\s+", " ", (raw or "").strip())
    if len(display) < 2 or len(display) > 32:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Username must be 2 to 32 characters.",
        )
    if not _USERNAME_RE.match(display):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Username can use letters, numbers, spaces, dots, underscores, or hyphens.",
        )
    return display, display.lower()


def _validate_station_if_present(home_station_id: str | None):
    if home_station_id and not database.get_station_by_id(home_station_id.strip()):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Nearest station '{home_station_id}' not found.",
        )


@app.post("/api/auth/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register_user(req: RegisterRequest):
    """Registers a new user account with username, password, and nearest metro station."""
    display_username, username_key = _normalize_username(req.username)
    if len(req.password or "") < 6:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password must be at least 6 characters.",
        )
    _validate_station_if_present(req.home_station_id)

    if database.get_user_by_username(username_key):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This username is already taken.",
        )

    pw_hash = auth.hash_password(req.password)
    user = database.create_user(
        username=username_key,
        name=display_username,
        password_hash=pw_hash,
        home_station_id=req.home_station_id,
    )
    token = auth.create_access_token(user.id, user.username or user.name)
    return AuthResponse(access_token=token, user=user)


@app.post("/api/auth/login", response_model=AuthResponse)
def login_user(req: LoginRequest):
    """Authenticates an existing user by username and password."""
    norm_username = re.sub(r"\s+", " ", (req.username or "").strip()).lower()
    existing = database.get_user_by_username(norm_username)
    if not existing or not auth.verify_password(req.password, existing["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password.",
        )
    user = UserProfile(
        id=int(existing["id"]),
        name=existing["name"],
        username=existing.get("username") or existing["name"],
        home_station_id=existing["home_station_id"] or "",
        created_at=existing["created_at"],
    )
    token = auth.create_access_token(user.id, user.username or user.name)
    return AuthResponse(access_token=token, user=user)


@app.get("/api/auth/me", response_model=UserProfile)
def get_me(user_id: int = Depends(auth.get_current_user_id)):
    """Returns the signed-in user's personal profile details."""
    row = database.get_user_by_id(user_id)
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    return UserProfile(
        id=int(row["id"]),
        name=row["name"],
        username=row.get("username") or row["name"],
        home_station_id=row["home_station_id"] or "",
        created_at=row["created_at"],
    )


@app.patch("/api/auth/me", response_model=UserProfile)
def update_me(req: UpdateProfileRequest, user_id: int = Depends(auth.get_current_user_id)):
    """Updates personal details (username, display name, nearest station) or password."""
    existing = database.get_user_by_id(user_id)
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    if req.name is not None and not req.name.strip():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Display name cannot be empty.")

    username_to_save = None
    if req.username is not None:
        _, username_key = _normalize_username(req.username)
        conflict = database.get_user_by_username(username_key)
        if conflict and int(conflict["id"]) != user_id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This username is already taken.",
            )
        username_to_save = username_key

    _validate_station_if_present(req.home_station_id if req.home_station_id else None)

    new_pw_hash = None
    if req.new_password:
        if len(req.new_password) < 6:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Password must be at least 6 characters.",
            )
        if not req.current_password or not auth.verify_password(req.current_password, existing["password_hash"]):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Current password is incorrect.",
            )
        new_pw_hash = auth.hash_password(req.new_password)

    updated = database.update_user_profile(
        user_id=user_id,
        name=req.name,
        username=username_to_save,
        home_station_id=req.home_station_id,
        new_password_hash=new_pw_hash,
    )
    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    return updated


@app.get("/api/user/history", response_model=List[SearchHistoryItem])
def get_user_history(user_id: int = Depends(auth.get_current_user_id)):
    """Returns previous meetup searches for the signed-in user."""
    return database.get_search_history(user_id)


@app.post("/api/user/history", response_model=SearchHistoryCreateResponse)
def save_user_history(req: SearchHistoryCreate, user_id: int = Depends(auth.get_current_user_id)):
    """Saves a completed meetup search and automatically upserts previous members."""
    stations_map = database.get_stations_map()
    dest_name = req.destination_station_name
    if not dest_name and req.destination_station_id in stations_map:
        dest_name = stations_map[req.destination_station_id].name

    enriched_friends: List[SearchHistoryFriend] = []
    for f in req.friends:
        st_name = f.origin_station_name
        if not st_name and f.origin_station_id in stations_map:
            st_name = stations_map[f.origin_station_id].name
        enriched_friends.append(
            SearchHistoryFriend(
                name=f.name.strip(),
                origin_station_id=f.origin_station_id,
                origin_station_name=st_name or f.origin_station_id,
            )
        )
        if f.origin_station_id in stations_map and f.name.strip():
            database.upsert_saved_member(user_id, f.name.strip(), f.origin_station_id)

    item = database.add_search_history(
        user_id=user_id,
        friends=enriched_friends,
        destination_station_id=req.destination_station_id,
        destination_station_name=dest_name or req.destination_station_id,
        plan_title=req.plan_title,
        total_detour_min=req.total_detour_min,
    )
    return SearchHistoryCreateResponse(
        history_item=item,
        saved_members=database.get_saved_members(user_id),
    )


@app.delete("/api/user/history/{item_id}")
def delete_user_history_item(item_id: int, user_id: int = Depends(auth.get_current_user_id)):
    """Deletes one search history entry belonging to the current user."""
    deleted = database.delete_search_history_item(user_id, item_id)
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="History item not found.")
    return {"deleted": True}


@app.delete("/api/user/history")
def clear_user_history(user_id: int = Depends(auth.get_current_user_id)):
    """Clears all previous searches for the current user."""
    database.clear_search_history(user_id)
    return {"cleared": True}


@app.get("/api/user/members", response_model=List[SavedMemberItem])
def get_user_members(user_id: int = Depends(auth.get_current_user_id)):
    """Returns previously used members with their most recent starting stations."""
    return database.get_saved_members(user_id)


@app.post("/api/user/members", response_model=List[SavedMemberItem])
def save_user_member(req: SavedMemberRequest, user_id: int = Depends(auth.get_current_user_id)):
    """Saves or updates a member + starting station for quick reuse."""
    if not req.member_name.strip():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Member name cannot be empty.")
    if not database.get_station_by_id(req.station_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Station not found.")
    database.upsert_saved_member(user_id, req.member_name.strip(), req.station_id)
    return database.get_saved_members(user_id)


@app.delete("/api/user/members/{member_id}")
def delete_user_member(member_id: int, user_id: int = Depends(auth.get_current_user_id)):
    """Removes a saved member from previous members list."""
    deleted = database.delete_saved_member(user_id, member_id)
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Saved member not found.")
    return {"deleted": True}


@app.post("/api/meetup/suggest-destinations", response_model=List[SuggestedDestinationOption])
def suggest_best_destinations(req: SuggestDestinationsRequest):
    """Suggests fair central hangout & transit hubs when destination is not yet fixed."""
    if not req.friends or len(req.friends) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least 2 friends are required to suggest fair destinations.",
        )
    stations_map = database.get_stations_map()
    for f in req.friends:
        if f.origin_station_id not in stations_map:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Origin station ID '{f.origin_station_id}' for friend '{f.name}' not found.",
            )
    any_uc = any(stations_map[f.origin_station_id].is_under_construction for f in req.friends)
    use_uc = True if any_uc else bool(req.include_under_construction)
    adj = build_adj_graph(database.get_all_edges(), include_under_construction=use_uc)
    options = suggest_destinations(
        friends=req.friends,
        stations_map=stations_map,
        adj=adj,
        vibe=req.vibe,
        max_results=req.max_results,
        include_under_construction=use_uc,
    )
    if not options:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No matching destination hub found for these starting stations.",
        )
    return options


@app.post("/api/rooms", response_model=MeetupRoomState, status_code=status.HTTP_201_CREATED)
def create_live_room(req: CreateRoomRequest):
    """Creates a live collaborative meetup room with a shareable 6-character code."""
    return database.create_meetup_room(
        host_name=req.host_name,
        client_id=req.client_id,
        origin_station_id=req.origin_station_id,
        reach_buffer_min=req.reach_buffer_min,
        destination_station_id=req.destination_station_id,
        start_time=req.start_time,
        time_mode=req.time_mode,
        target_arrival_time=req.target_arrival_time,
        include_under_construction=req.include_under_construction,
        latitude=req.latitude,
        longitude=req.longitude,
        nearest_station_id=req.nearest_station_id,
        nearest_station_distance_km=req.nearest_station_distance_km,
        initial_friends=req.initial_friends or None,
    )


@app.get("/api/rooms/{room_code}", response_model=MeetupRoomState)
def get_live_room(room_code: str):
    """Retrieves current live meetup room settings and member statuses."""
    room = database.get_meetup_room(room_code)
    if not room:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Live room not found.")
    return room


@app.patch("/api/rooms/{room_code}", response_model=MeetupRoomState)
def patch_live_room(room_code: str, req: UpdateRoomSettingsRequest):
    """Updates shared room destination, start time, or Ph-IV/V toggle."""
    room = database.update_meetup_room_settings(
        room_code=room_code,
        destination_station_id=req.destination_station_id,
        start_time=req.start_time,
        time_mode=req.time_mode,
        target_arrival_time=req.target_arrival_time,
        include_under_construction=req.include_under_construction,
    )
    if not room:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Live room not found.")
    return room


@app.post("/api/rooms/{room_code}/member", response_model=MeetupRoomState)
def upsert_live_room_member(room_code: str, req: UpsertRoomMemberRequest):
    """Joins or updates a member's starting station, live GPS coordinates, reach buffer, and status."""
    room = database.upsert_meetup_room_member(
        room_code=room_code,
        client_id=req.client_id,
        member_name=req.member_name,
        origin_station_id=req.origin_station_id,
        reach_buffer_min=req.reach_buffer_min,
        status_val=req.status,
        latitude=req.latitude,
        longitude=req.longitude,
        nearest_station_id=req.nearest_station_id,
        nearest_station_distance_km=req.nearest_station_distance_km,
        location_updated_at=req.location_updated_at,
    )
    if not room:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Live room not found.")
    return room


@app.delete("/api/rooms/{room_code}/member/{client_id}", response_model=MeetupRoomState)
def delete_live_room_member(room_code: str, client_id: str):
    """Removes a member from a live meetup room."""
    room = database.remove_meetup_room_member(room_code=room_code, client_id=client_id)
    if not room:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Live room not found.")
    return room
