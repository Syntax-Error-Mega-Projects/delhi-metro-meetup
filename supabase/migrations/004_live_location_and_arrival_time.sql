-- Live GPS telemetry per room member + target arrival time sync on rooms

ALTER TABLE public.meetup_rooms
  ADD COLUMN IF NOT EXISTS time_mode TEXT NOT NULL DEFAULT 'depart',
  ADD COLUMN IF NOT EXISTS target_arrival_time TEXT NOT NULL DEFAULT '';

ALTER TABLE public.meetup_room_members
  ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS nearest_station_id TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS nearest_station_distance_km REAL,
  ADD COLUMN IF NOT EXISTS location_updated_at TIMESTAMPTZ;
