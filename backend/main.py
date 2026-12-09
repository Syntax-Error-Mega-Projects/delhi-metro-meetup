from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
import re
import secrets
import time
from typing import List

from models import (
    AnalyzeRequest,
    AuthResponse,
    BreakdownRequest,
    HealthResponse,
    LoginRequest,
    MeetupBreakdownResponse,
    MeetupOption,
    OtpRequestPayload,
    OtpRequestResponse,
    OtpVerifyPayload,
    OtpVerifyResponse,
    Preset,
    ProgressivePlan,
    ProgressivePlanRequest,
    RegisterRequest,
    ResetPasswordRequest,
    SavedMemberItem,
    SavedMemberRequest,
    SearchHistoryCreate,
    SearchHistoryCreateResponse,
    SearchHistoryFriend,
    SearchHistoryItem,
    Station,
    TrackSegment,
    UpdateProfileRequest,
    UserProfile,
)
import auth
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


# =============================================================================
# Authentication, Profile, Previous Searches & Saved Members Endpoints
# =============================================================================

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _validate_user_fields(name: str | None = None, email: str | None = None, password: str | None = None, home_station_id: str | None = None):
    if name is not None and not name.strip():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Full name cannot be empty.")
    if email is not None and not _EMAIL_RE.match(email.strip()):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Please enter a valid email address.")
    if password is not None and len(password) < 6:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Password must be at least 6 characters.")
    if home_station_id:
        if not database.get_station_by_id(home_station_id.strip()):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Home station '{home_station_id}' not found.")


@app.post("/api/auth/otp/request", response_model=OtpRequestResponse)
def request_auth_otp(req: OtpRequestPayload):
    """Generates independent 6-digit Email OTP & Mobile OTP challenges with 10-minute expiry."""
    purpose = (req.purpose or "register").strip().lower()
    if purpose not in ("register", "reset_password"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid OTP purpose.")

    norm_email = (req.email or "").strip().lower()
    if not _EMAIL_RE.match(norm_email):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Please enter a valid email address.")

    try:
        norm_phone = auth.normalize_phone(req.phone)
    except ValueError as err:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(err))

    if purpose == "register":
        if database.get_user_by_email(norm_email):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An account with this email already exists.",
            )
        if database.get_user_by_phone(norm_phone):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An account with this mobile number already exists.",
            )
    else:
        existing = database.get_user_by_email(norm_email)
        if not existing:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No account found with this email address.",
            )
        stored_phone = (existing.get("phone") or "").strip()
        if stored_phone:
            try:
                stored_norm = auth.normalize_phone(stored_phone)
            except ValueError:
                stored_norm = stored_phone
            if stored_norm != norm_phone:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Mobile number does not match the registered mobile number for this account.",
                )

    challenge_id = secrets.token_urlsafe(18)
    email_otp = auth.generate_otp_code()
    phone_otp = auth.generate_otp_code()
    expires_at = int(time.time()) + 600

    database.create_otp_challenge(
        challenge_id=challenge_id,
        purpose=purpose,
        email=norm_email,
        phone=norm_phone,
        email_code_hash=auth.hash_otp_code(challenge_id, "email", email_otp),
        phone_code_hash=auth.hash_otp_code(challenge_id, "phone", phone_otp),
        expires_at=expires_at,
    )

    email_sent = auth.try_send_email_otp(norm_email, email_otp, purpose)
    sms_sent = auth.try_send_sms_otp(norm_phone, phone_otp, purpose)

    if email_sent and sms_sent:
        delivery_mode = "live"
        delivery_note = f"OTPs sent to {auth.mask_email(norm_email)} and {auth.mask_phone(norm_phone)}."
    elif email_sent:
        delivery_mode = "preview"
        delivery_note = (
            f"Email OTP sent to {auth.mask_email(norm_email)}. "
            "SMS gateway is not configured on this server — use the mobile verification code shown below."
        )
    elif sms_sent:
        delivery_mode = "preview"
        delivery_note = (
            f"Mobile OTP sent to {auth.mask_phone(norm_phone)}. "
            "SMTP email gateway is not configured on this server — use the email verification code shown below."
        )
    else:
        delivery_mode = "preview"
        delivery_note = (
            "Live Email/SMS gateway is not configured in this environment — "
            "enter the generated Email OTP and Mobile OTP below to verify."
        )

    return OtpRequestResponse(
        challenge_id=challenge_id,
        expires_in_seconds=600,
        delivery_mode=delivery_mode,
        delivery_note=delivery_note,
        masked_email=auth.mask_email(norm_email),
        masked_phone=auth.mask_phone(norm_phone),
        preview_email_otp=None if email_sent else email_otp,
        preview_phone_otp=None if sms_sent else phone_otp,
    )


@app.post("/api/auth/otp/verify", response_model=OtpVerifyResponse)
def verify_auth_otp(req: OtpVerifyPayload):
    """Verifies both Email OTP and Mobile OTP against salted HMAC hashes and returns a single-use proof token."""
    challenge = database.get_otp_challenge(req.challenge_id)
    if not challenge:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Verification session not found. Please request new OTPs.",
        )
    if challenge.get("consumed_at"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Verification challenge already used. Please request new OTPs.",
        )
    if int(time.time()) > int(challenge["expires_at"]):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="OTP codes expired after 10 minutes. Please resend OTPs.",
        )
    if int(challenge["attempts"]) >= 5:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many incorrect OTP attempts. Please request new OTP codes.",
        )

    email_ok = auth.verify_otp_code(
        req.challenge_id, "email", req.email_otp, challenge["email_code_hash"]
    )
    phone_ok = auth.verify_otp_code(
        req.challenge_id, "phone", req.phone_otp, challenge["phone_code_hash"]
    )
    if not email_ok or not phone_ok:
        attempts = database.increment_otp_attempts(req.challenge_id)
        remaining = max(0, 5 - attempts)
        if not email_ok and not phone_ok:
            which = "Email and Mobile OTPs are incorrect"
        elif not email_ok:
            which = "Email OTP is incorrect"
        else:
            which = "Mobile OTP is incorrect"
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS if remaining == 0 else status.HTTP_400_BAD_REQUEST,
            detail=f"{which}. {remaining} attempt{'s' if remaining != 1 else ''} remaining.",
        )

    database.mark_otp_challenge_verified(req.challenge_id)
    proof_token = auth.create_otp_verification_token(
        challenge_id=req.challenge_id,
        purpose=challenge["purpose"],
        email=challenge["email"],
        phone=challenge["phone"],
    )
    return OtpVerifyResponse(
        verification_token=proof_token,
        purpose=challenge["purpose"],
        email=challenge["email"],
        phone=challenge["phone"],
        verified=True,
    )


def _require_verified_otp_token(verification_token: str, expected_purpose: str, email: str, phone: str) -> str:
    payload = auth.decode_otp_verification_token(verification_token or "")
    if not payload or payload.get("purpose") != expected_purpose:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Please verify both Email OTP and Mobile OTP before continuing.",
        )
    if payload.get("email") != email.strip().lower() or payload.get("phone") != phone.strip():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Verified OTP does not match the entered email or mobile number.",
        )
    challenge_id = str(payload.get("cid") or "")
    if not challenge_id or not database.consume_otp_challenge(challenge_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="OTP verification expired or already used. Please request a fresh OTP.",
        )
    return challenge_id


@app.post("/api/auth/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register_user(req: RegisterRequest):
    """Registers a new user account only after both Email OTP and Mobile OTP are verified."""
    _validate_user_fields(
        name=req.name,
        email=req.email,
        password=req.password,
        home_station_id=req.home_station_id,
    )
    try:
        norm_phone = auth.normalize_phone(req.phone)
    except ValueError as err:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(err))

    norm_email = req.email.strip().lower()
    if database.get_user_by_email(norm_email):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )
    if database.get_user_by_phone(norm_phone):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this mobile number already exists.",
        )

    _require_verified_otp_token(req.verification_token, "register", norm_email, norm_phone)

    pw_hash = auth.hash_password(req.password)
    user = database.create_user(
        name=req.name,
        email=norm_email,
        password_hash=pw_hash,
        phone=norm_phone,
        home_station_id=req.home_station_id,
        email_verified=True,
        phone_verified=True,
    )
    token = auth.create_access_token(user.id, user.email)
    return AuthResponse(access_token=token, user=user)


@app.post("/api/auth/reset-password", response_model=AuthResponse)
def reset_password(req: ResetPasswordRequest):
    """Resets password using a verified dual Email + Mobile OTP proof token."""
    norm_email = req.email.strip().lower()
    _validate_user_fields(email=norm_email, password=req.new_password)
    try:
        norm_phone = auth.normalize_phone(req.phone)
    except ValueError as err:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(err))

    existing = database.get_user_by_email(norm_email)
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User account not found.")

    _require_verified_otp_token(req.verification_token, "reset_password", norm_email, norm_phone)

    pw_hash = auth.hash_password(req.new_password)
    updated = database.update_user_profile(
        user_id=int(existing["id"]),
        phone=norm_phone,
        new_password_hash=pw_hash,
    )
    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    token = auth.create_access_token(updated.id, updated.email)
    return AuthResponse(access_token=token, user=updated)


@app.post("/api/auth/login", response_model=AuthResponse)
def login_user(req: LoginRequest):
    """Authenticates an existing user and returns a signed bearer token + profile."""
    existing = database.get_user_by_email(req.email)
    if not existing or not auth.verify_password(req.password, existing["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    user = UserProfile(
        id=int(existing["id"]),
        name=existing["name"],
        email=existing["email"],
        phone=existing["phone"] or "",
        home_station_id=existing["home_station_id"] or "",
        email_verified=bool(existing.get("email_verified", False)),
        phone_verified=bool(existing.get("phone_verified", False)),
        created_at=existing["created_at"],
    )
    token = auth.create_access_token(user.id, user.email)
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
        email=row["email"],
        phone=row["phone"] or "",
        home_station_id=row["home_station_id"] or "",
        email_verified=bool(row.get("email_verified", False)),
        phone_verified=bool(row.get("phone_verified", False)),
        created_at=row["created_at"],
    )


@app.patch("/api/auth/me", response_model=UserProfile)
def update_me(req: UpdateProfileRequest, user_id: int = Depends(auth.get_current_user_id)):
    """Updates personal details (name, email, phone, home station) or password."""
    existing = database.get_user_by_id(user_id)
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    _validate_user_fields(
        name=req.name,
        email=req.email,
        password=req.new_password if req.new_password else None,
        home_station_id=req.home_station_id if req.home_station_id else None,
    )

    if req.email is not None and req.email.strip().lower() != existing["email"].lower():
        conflict = database.get_user_by_email(req.email)
        if conflict and int(conflict["id"]) != user_id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Another account already uses this email address.",
            )

    new_pw_hash = None
    if req.new_password:
        if not req.current_password or not auth.verify_password(req.current_password, existing["password_hash"]):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Current password is incorrect.",
            )
        new_pw_hash = auth.hash_password(req.new_password)

    updated = database.update_user_profile(
        user_id=user_id,
        name=req.name,
        email=req.email,
        phone=req.phone,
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
