-- Live Collaborative Meetup Rooms (Supabase Postgres + Realtime)

CREATE TABLE IF NOT EXISTS public.meetup_rooms (
  room_code TEXT PRIMARY KEY,
  host_name TEXT NOT NULL DEFAULT 'Host',
  destination_station_id TEXT NOT NULL DEFAULT '',
  start_time TEXT NOT NULL DEFAULT '',
  include_under_construction BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.meetup_room_members (
  id BIGSERIAL PRIMARY KEY,
  room_code TEXT NOT NULL REFERENCES public.meetup_rooms(room_code) ON DELETE CASCADE,
  client_id TEXT NOT NULL,
  member_name TEXT NOT NULL,
  origin_station_id TEXT NOT NULL DEFAULT '',
  reach_buffer_min INTEGER NOT NULL DEFAULT 0 CHECK (reach_buffer_min >= 0 AND reach_buffer_min <= 120),
  status TEXT NOT NULL DEFAULT 'planning',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (room_code, client_id)
);

CREATE INDEX IF NOT EXISTS idx_meetup_room_members_room_id ON public.meetup_room_members(room_code, id);

ALTER TABLE public.meetup_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meetup_room_members ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON public.meetup_rooms TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.meetup_room_members TO anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.meetup_room_members_id_seq TO anon, authenticated;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'meetup_rooms' AND policyname = 'meetup_rooms_public_select') THEN
    CREATE POLICY meetup_rooms_public_select ON public.meetup_rooms FOR SELECT TO anon, authenticated USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'meetup_rooms' AND policyname = 'meetup_rooms_public_insert') THEN
    CREATE POLICY meetup_rooms_public_insert ON public.meetup_rooms FOR INSERT TO anon, authenticated WITH CHECK (length(room_code) >= 4 AND length(room_code) <= 12);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'meetup_rooms' AND policyname = 'meetup_rooms_public_update') THEN
    CREATE POLICY meetup_rooms_public_update ON public.meetup_rooms FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (length(room_code) >= 4 AND length(room_code) <= 12);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'meetup_room_members' AND policyname = 'room_members_public_select') THEN
    CREATE POLICY room_members_public_select ON public.meetup_room_members FOR SELECT TO anon, authenticated USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'meetup_room_members' AND policyname = 'room_members_public_insert') THEN
    CREATE POLICY room_members_public_insert ON public.meetup_room_members FOR INSERT TO anon, authenticated WITH CHECK (length(trim(member_name)) >= 1);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'meetup_room_members' AND policyname = 'room_members_public_update') THEN
    CREATE POLICY room_members_public_update ON public.meetup_room_members FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (length(trim(member_name)) >= 1);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'meetup_room_members' AND policyname = 'room_members_public_delete') THEN
    CREATE POLICY room_members_public_delete ON public.meetup_room_members FOR DELETE TO anon, authenticated USING (true);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'meetup_rooms'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.meetup_rooms;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'meetup_room_members'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.meetup_room_members;
  END IF;
END $$;
