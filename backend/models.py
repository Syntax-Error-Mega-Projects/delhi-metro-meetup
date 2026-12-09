from typing import List, Optional
from pydantic import BaseModel, Field


class Station(BaseModel):
    id: str
    name: str
    line: str
    line_code: str
    is_interchange: bool
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    map_x: Optional[float] = None
    map_y: Optional[float] = None
    is_under_construction: bool = False
    label_pos: str = "N"


class TrackSegment(BaseModel):
    source_station_id: str
    target_station_id: str
    line: str
    travel_time_min: float
    distance_km: Optional[float] = None
    is_under_construction: bool = False


class FriendInput(BaseModel):
    name: str
    origin_station_id: str


class AnalyzeRequest(BaseModel):
    friends: List[FriendInput]
    destination_station_id: str
    max_results: int = Field(default=5, ge=1, le=20)
    include_under_construction: Optional[bool] = None


class MeetupOption(BaseModel):
    meetup_station_id: str
    meetup_station_name: str
    is_interchange: bool
    lines: List[str]
    total_group_travel_time_min: float
    max_travel_time_min: float
    min_travel_time_min: float
    wait_time_spread_min: float
    score: float
    is_hub_fallback: bool = False


class LegDetail(BaseModel):
    from_station_id: str
    from_station_name: str
    to_station_id: str
    to_station_name: str
    path_stations: List[Station]
    lines_used: List[str]
    travel_time_min: float
    num_stations: int
    interchanges: List[str]


class FriendLegBreakdown(BaseModel):
    friend_name: str
    origin_station_id: str
    origin_station_name: str
    leg1: LegDetail
    leg2: LegDetail
    total_travel_time_min: float
    arrival_offset_min: float


class GroupSummary(BaseModel):
    meetup_station_id: str
    meetup_station_name: str
    destination_station_id: str
    destination_station_name: str
    total_group_travel_time_min: float
    max_friend_leg1_time_min: float
    min_friend_leg1_time_min: float
    wait_time_spread_min: float
    first_to_arrive_friend: str
    last_to_arrive_friend: str


class BreakdownRequest(BaseModel):
    friends: List[FriendInput]
    destination_station_id: str
    selected_meetup_station_id: str
    include_under_construction: Optional[bool] = None


class MeetupBreakdownResponse(BaseModel):
    meetup_station: Station
    destination_station: Station
    group_summary: GroupSummary
    friends_breakdown: List[FriendLegBreakdown]


class Preset(BaseModel):
    id: str
    name: str
    description: str
    friends: List[FriendInput]
    destination_station_id: str


class HealthResponse(BaseModel):
    status: str
    database: str
    station_count: int


class ProgressivePlanRequest(BaseModel):
    friends: List[FriendInput]
    destination_station_id: str
    max_plans: int = Field(default=3, ge=1, le=5)
    include_under_construction: Optional[bool] = None


class RouteEdgeLeg(BaseModel):
    member_names: List[str]
    member_indices: List[int]
    from_station_id: str
    from_station_name: str
    to_station_id: str
    to_station_name: str
    path_stations: List[Station]
    lines_used: List[str]
    travel_time_min: float
    departure_clock_min: float
    arrival_clock_min: float


class MergeEvent(BaseModel):
    step_number: int
    station: Station
    event_type: str  # "MEET" | "JOIN" | "ARRIVE"
    description: str
    arriving_groups: List[List[str]]
    combined_members: List[str]
    combined_member_indices: List[int]
    at_clock_min: float
    wait_spread_min: float


class PersonProgressiveItinerary(BaseModel):
    friend_name: str
    friend_index: int
    origin_station_id: str
    origin_station_name: str
    join_station_id: str
    join_station_name: str
    direct_time_min: float
    total_ride_time_min: float
    detour_min: float
    recommended_leave_at_min: float
    full_path_stations: List[Station]
    lines_used: List[str]
    interchanges: List[str]


class ProgressivePlan(BaseModel):
    plan_rank: int
    plan_title: str
    destination_station: Station
    route_legs: List[RouteEdgeLeg]
    merge_events: List[MergeEvent]
    person_itineraries: List[PersonProgressiveItinerary]
    total_detour_min: float
    total_shared_person_min: float
    max_travel_time_min: float
    total_arrival_clock_min: float
    score: float


# =============================================================================
# Authentication, Profile, Previous Members & Search History Models
# =============================================================================


class OtpRequestPayload(BaseModel):
    purpose: str = "register"  # "register" | "reset_password"
    email: str
    phone: str = ""


class OtpRequestResponse(BaseModel):
    challenge_id: str
    expires_in_seconds: int
    delivery_mode: str  # "live" | "preview"
    delivery_note: str
    masked_email: str
    masked_phone: str = ""
    preview_email_otp: Optional[str] = None
    preview_phone_otp: Optional[str] = None


class OtpVerifyPayload(BaseModel):
    challenge_id: str
    email_otp: str


class OtpVerifyResponse(BaseModel):
    verification_token: str
    purpose: str
    email: str
    phone: str = ""
    verified: bool = True


class RegisterRequest(BaseModel):
    name: str
    email: str
    phone: str = ""
    password: str
    home_station_id: str = ""
    verification_token: str


class ResetPasswordRequest(BaseModel):
    email: str
    phone: str = ""
    new_password: str
    verification_token: str


class LoginRequest(BaseModel):
    email: str
    password: str


class UserProfile(BaseModel):
    id: int
    name: str
    email: str
    phone: str = ""
    home_station_id: str = ""
    email_verified: bool = False
    phone_verified: bool = False
    created_at: str


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserProfile


class UpdateProfileRequest(BaseModel):
    name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    home_station_id: Optional[str] = None
    current_password: Optional[str] = None
    new_password: Optional[str] = None


class SavedMemberRequest(BaseModel):
    member_name: str
    station_id: str


class SavedMemberItem(BaseModel):
    id: int
    member_name: str
    station_id: str
    station_name: str = ""
    last_used_at: str


class SearchHistoryFriend(BaseModel):
    name: str
    origin_station_id: str
    origin_station_name: str = ""


class SearchHistoryCreate(BaseModel):
    friends: List[SearchHistoryFriend]
    destination_station_id: str
    destination_station_name: str = ""
    plan_title: str = ""
    total_detour_min: float = 0.0


class SearchHistoryItem(BaseModel):
    id: int
    friends: List[SearchHistoryFriend]
    destination_station_id: str
    destination_station_name: str
    plan_title: str = ""
    total_detour_min: float = 0.0
    created_at: str


class SearchHistoryCreateResponse(BaseModel):
    history_item: SearchHistoryItem
    saved_members: List[SavedMemberItem]


