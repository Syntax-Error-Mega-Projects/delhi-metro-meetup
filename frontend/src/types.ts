export interface Station {
  id: string;
  name: string;
  line: string;
  line_code: string;
  is_interchange: boolean;
  latitude?: number;
  longitude?: number;
  map_x?: number;
  map_y?: number;
  is_under_construction?: boolean;
  label_pos?: string;
}

export interface TrackSegment {
  source_station_id: string;
  target_station_id: string;
  line: string;
  travel_time_min: number;
  distance_km?: number | null;
  is_under_construction?: boolean;
}

export interface FriendInput {
  name: string;
  origin_station_id: string;
  reach_buffer_min?: number;
}

export interface MeetupOption {
  meetup_station_id: string;
  meetup_station_name: string;
  is_interchange: boolean;
  lines: string[];
  total_group_travel_time_min: number;
  max_travel_time_min: number;
  min_travel_time_min: number;
  wait_time_spread_min: number;
  score: number;
  is_hub_fallback?: boolean;
}

export interface LegDetail {
  from_station_id: string;
  from_station_name: string;
  to_station_id: string;
  to_station_name: string;
  path_stations: Station[];
  lines_used: string[];
  travel_time_min: number;
  num_stations: number;
  interchanges: string[];
}

export interface FriendLegBreakdown {
  friend_name: string;
  origin_station_id: string;
  origin_station_name: string;
  leg1: LegDetail;
  leg2: LegDetail;
  total_travel_time_min: number;
  arrival_offset_min: number;
}

export interface GroupSummary {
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

export interface MeetupBreakdownResponse {
  meetup_station: Station;
  destination_station: Station;
  group_summary: GroupSummary;
  friends_breakdown: FriendLegBreakdown[];
}

export interface Preset {
  id: string;
  name: string;
  description: string;
  friends: FriendInput[];
  destination_station_id: string;
}

export interface AnalyzeRequest {
  friends: FriendInput[];
  destination_station_id: string;
  max_results?: number;
  include_under_construction?: boolean | null;
}

export interface BreakdownRequest {
  friends: FriendInput[];
  destination_station_id: string;
  selected_meetup_station_id: string;
  include_under_construction?: boolean | null;
}

export type MapClickMode =
  | { type: 'add_member' }
  | { type: 'pick_origin'; friendIndex: number }
  | { type: 'set_destination' }
  | { type: 'inspect' };

export type PlanningMode = 'progressive' | 'single_hub';

export interface ProgressivePlanRequest {
  friends: FriendInput[];
  destination_station_id: string;
  max_plans?: number;
  include_under_construction?: boolean | null;
}

export interface RouteEdgeLeg {
  member_names: string[];
  member_indices: number[];
  from_station_id: string;
  from_station_name: string;
  to_station_id: string;
  to_station_name: string;
  path_stations: Station[];
  lines_used: string[];
  travel_time_min: number;
  departure_clock_min: number;
  arrival_clock_min: number;
}

export interface MergeEvent {
  step_number: number;
  station: Station;
  event_type: string;
  description: string;
  arriving_groups: string[][];
  combined_members: string[];
  combined_member_indices: number[];
  at_clock_min: number;
  wait_spread_min: number;
}

export interface PersonProgressiveItinerary {
  friend_name: string;
  friend_index: number;
  origin_station_id: string;
  origin_station_name: string;
  join_station_id: string;
  join_station_name: string;
  direct_time_min: number;
  total_ride_time_min: number;
  detour_min: number;
  recommended_leave_at_min: number;
  full_path_stations: Station[];
  lines_used: string[];
  interchanges: string[];
  reach_buffer_min?: number;
}

export interface ProgressivePlan {
  plan_rank: number;
  plan_title: string;
  destination_station: Station;
  route_legs: RouteEdgeLeg[];
  merge_events: MergeEvent[];
  person_itineraries: PersonProgressiveItinerary[];
  total_detour_min: number;
  total_shared_person_min: number;
  max_travel_time_min: number;
  total_arrival_clock_min: number;
  score: number;
}

export interface UserProfile {
  id: number | string;
  name: string;
  username?: string;
  email?: string;
  phone?: string;
  home_station_id: string;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: UserProfile;
}

export interface RegisterRequest {
  username: string;
  password: string;
  home_station_id: string;
}

export interface LoginRequest {
  username: string;
  password: string;
}

export interface UpdateProfileRequest {
  name?: string;
  username?: string;
  home_station_id?: string;
  current_password?: string;
  new_password?: string;
}

export interface SavedMemberItem {
  id: number;
  member_name: string;
  station_id: string;
  station_name: string;
  last_used_at: string;
}

export interface SearchHistoryFriend {
  name: string;
  origin_station_id: string;
  origin_station_name?: string;
}

export interface SearchHistoryItem {
  id: number;
  friends: SearchHistoryFriend[];
  destination_station_id: string;
  destination_station_name: string;
  plan_title: string;
  total_detour_min: number;
  created_at: string;
}

export interface SearchHistoryCreate {
  friends: SearchHistoryFriend[];
  destination_station_id: string;
  destination_station_name?: string;
  plan_title?: string;
  total_detour_min?: number;
}

export type HubVibe = 'all' | 'cafes' | 'shopping' | 'heritage' | 'nature' | 'budget';

export interface SuggestDestinationsRequest {
  friends: FriendInput[];
  vibe?: HubVibe;
  max_results?: number;
  include_under_construction?: boolean | null;
}

export interface SuggestedDestinationOption {
  station_id: string;
  station_name: string;
  line: string;
  line_code: string;
  is_interchange: boolean;
  vibes: string[];
  hangout_note: string;
  max_travel_time_min: number;
  min_travel_time_min: number;
  total_group_travel_time_min: number;
  wait_time_spread_min: number;
  per_friend_minutes: number[];
  score: number;
}

export type LiveMemberStatus = 'planning' | 'heading' | 'boarded' | 'waiting' | 'arrived';

export type TimeSchedulingMode = 'depart' | 'arrive';

export interface MeetupRoomMember {
  id?: number;
  room_code: string;
  client_id: string;
  member_name: string;
  origin_station_id: string;
  reach_buffer_min: number;
  status: LiveMemberStatus;
  latitude?: number | null;
  longitude?: number | null;
  nearest_station_id?: string;
  nearest_station_distance_km?: number | null;
  location_updated_at?: string | null;
  updated_at: string;
}

export interface MeetupRoomState {
  room_code: string;
  host_name: string;
  destination_station_id: string;
  start_time: string;
  time_mode?: TimeSchedulingMode;
  target_arrival_time?: string;
  include_under_construction: boolean;
  created_at: string;
  updated_at: string;
  members: MeetupRoomMember[];
}

export interface CreateRoomRequest {
  host_name: string;
  client_id: string;
  origin_station_id?: string;
  reach_buffer_min?: number;
  destination_station_id?: string;
  start_time?: string;
  time_mode?: TimeSchedulingMode;
  target_arrival_time?: string;
  include_under_construction?: boolean;
  latitude?: number | null;
  longitude?: number | null;
  nearest_station_id?: string;
  nearest_station_distance_km?: number | null;
  initial_friends?: FriendInput[];
}

export interface SearchHistoryCreateResponse {
  history_item: SearchHistoryItem;
  saved_members: SavedMemberItem[];
}

