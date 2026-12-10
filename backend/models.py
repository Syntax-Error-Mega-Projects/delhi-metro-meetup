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
    reach_buffer_min: int = Field(default=0, ge=0, le=120)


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
    reach_buffer_min: int = 0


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


class SuggestDestinationsRequest(BaseModel):
    friends: List[FriendInput]
    vibe: Optional[str] = None  # "all" | "cafes" | "shopping" | "heritage" | "nature" | "budget"
    max_results: int = Field(default=8, ge=1, le=20)
    include_under_construction: Optional[bool] = None


class SuggestedDestinationOption(BaseModel):
    station_id: str
    station_name: str
    line: str
    line_code: str
    is_interchange: bool
    vibes: List[str]
    hangout_note: str
    max_travel_time_min: float
    min_travel_time_min: float
    total_group_travel_time_min: float
    wait_time_spread_min: float
    per_friend_minutes: List[float]
    score: float


# =============================================================================
# Live Meetup Room Collaboration Models
# =============================================================================


class MeetupRoomMember(BaseModel):
    id: int = 0
    room_code: str
    client_id: str
    member_name: str
    origin_station_id: str = ""
    reach_buffer_min: int = 0
    status: str = "planning"
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    nearest_station_id: str = ""
    nearest_station_distance_km: Optional[float] = None
    location_updated_at: Optional[str] = None
    updated_at: str = ""


class MeetupRoomState(BaseModel):
    room_code: str
    host_name: str = "Host"
    destination_station_id: str = ""
    start_time: str = ""
    time_mode: str = "depart"
    target_arrival_time: str = ""
    include_under_construction: bool = False
    created_at: str = ""
    updated_at: str = ""
    members: List[MeetupRoomMember] = []


class CreateRoomRequest(BaseModel):
    host_name: str = "Host"
    client_id: str
    origin_station_id: str = ""
    reach_buffer_min: int = Field(default=0, ge=0, le=120)
    destination_station_id: str = ""
    start_time: str = ""
    time_mode: str = "depart"
    target_arrival_time: str = ""
    include_under_construction: bool = False
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    nearest_station_id: str = ""
    nearest_station_distance_km: Optional[float] = None
    initial_friends: List[FriendInput] = []


class UpdateRoomSettingsRequest(BaseModel):
    destination_station_id: Optional[str] = None
    start_time: Optional[str] = None
    time_mode: Optional[str] = None
    target_arrival_time: Optional[str] = None
    include_under_construction: Optional[bool] = None


class UpsertRoomMemberRequest(BaseModel):
    client_id: str
    member_name: str
    origin_station_id: str = ""
    reach_buffer_min: int = Field(default=0, ge=0, le=120)
    status: str = "planning"
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    nearest_station_id: str = ""
    nearest_station_distance_km: Optional[float] = None
    location_updated_at: Optional[str] = None


# =============================================================================
# Authentication, Profile, Previous Members & Search History Models
# =============================================================================


class RegisterRequest(BaseModel):
    username: str
    password: str
    home_station_id: str = ""


class LoginRequest(BaseModel):
    username: str
    password: str


class UserProfile(BaseModel):
    id: int
    name: str
    username: str = ""
    home_station_id: str = ""
    created_at: str


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserProfile


class UpdateProfileRequest(BaseModel):
    name: Optional[str] = None
    username: Optional[str] = None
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


