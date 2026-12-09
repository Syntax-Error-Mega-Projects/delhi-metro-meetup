-- Delhi-NCR Metro Meetup: Profiles, Saved Members, Search History, and Server-Side OTP Challenges

CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    home_station_id TEXT NOT NULL DEFAULT '',
    email_verified BOOLEAN NOT NULL DEFAULT FALSE,
    phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS profiles_email_lower_uidx
    ON public.profiles (LOWER(email));

CREATE UNIQUE INDEX IF NOT EXISTS profiles_phone_nonempty_uidx
    ON public.profiles (phone)
    WHERE phone <> '';

CREATE TABLE IF NOT EXISTS public.saved_members (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    member_name TEXT NOT NULL,
    member_name_key TEXT NOT NULL,
    station_id TEXT NOT NULL,
    last_used_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, member_name_key)
);

CREATE INDEX IF NOT EXISTS saved_members_user_last_used_idx
    ON public.saved_members (user_id, last_used_at DESC);

CREATE TABLE IF NOT EXISTS public.search_history (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    friends JSONB NOT NULL DEFAULT '[]'::jsonb,
    destination_station_id TEXT NOT NULL,
    destination_station_name TEXT NOT NULL,
    plan_title TEXT NOT NULL DEFAULT '',
    total_detour_min DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS search_history_user_id_desc_idx
    ON public.search_history (user_id, id DESC);

CREATE TABLE IF NOT EXISTS public.otp_challenges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    purpose TEXT NOT NULL CHECK (purpose IN ('register', 'reset_password')),
    email TEXT NOT NULL,
    phone TEXT NOT NULL,
    email_code_hash TEXT NOT NULL,
    phone_code_hash TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    expires_at TIMESTAMPTZ NOT NULL,
    verified_at TIMESTAMPTZ,
    consumed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS otp_challenges_email_created_idx
    ON public.otp_challenges (LOWER(email), created_at DESC);

CREATE INDEX IF NOT EXISTS otp_challenges_expires_idx
    ON public.otp_challenges (expires_at);

CREATE OR REPLACE FUNCTION public.handle_profile_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at := NOW();
    IF current_user = 'authenticated' THEN
        IF LOWER(NEW.email) IS DISTINCT FROM LOWER(OLD.email) THEN
            NEW.email_verified := FALSE;
        ELSE
            NEW.email_verified := OLD.email_verified;
        END IF;

        IF NEW.phone IS DISTINCT FROM OLD.phone THEN
            NEW.phone_verified := FALSE;
        ELSE
            NEW.phone_verified := OLD.phone_verified;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_profile_before_update ON public.profiles;
CREATE TRIGGER on_profile_before_update
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_profile_update();

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.search_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.otp_challenges ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.otp_challenges FROM anon, authenticated, PUBLIC;
REVOKE ALL ON TABLE public.profiles FROM anon, PUBLIC;
REVOKE ALL ON TABLE public.saved_members FROM anon, PUBLIC;
REVOKE ALL ON TABLE public.search_history FROM anon, PUBLIC;

GRANT SELECT, INSERT, UPDATE ON TABLE public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.saved_members TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.search_history TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

CREATE POLICY "profiles_select_own"
    ON public.profiles FOR SELECT
    TO authenticated
    USING ((SELECT auth.uid()) = id);

CREATE POLICY "profiles_insert_own"
    ON public.profiles FOR INSERT
    TO authenticated
    WITH CHECK ((SELECT auth.uid()) = id);

CREATE POLICY "profiles_update_own"
    ON public.profiles FOR UPDATE
    TO authenticated
    USING ((SELECT auth.uid()) = id)
    WITH CHECK ((SELECT auth.uid()) = id);

CREATE POLICY "saved_members_select_own"
    ON public.saved_members FOR SELECT
    TO authenticated
    USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "saved_members_insert_own"
    ON public.saved_members FOR INSERT
    TO authenticated
    WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "saved_members_update_own"
    ON public.saved_members FOR UPDATE
    TO authenticated
    USING ((SELECT auth.uid()) = user_id)
    WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "saved_members_delete_own"
    ON public.saved_members FOR DELETE
    TO authenticated
    USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "search_history_select_own"
    ON public.search_history FOR SELECT
    TO authenticated
    USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "search_history_insert_own"
    ON public.search_history FOR INSERT
    TO authenticated
    WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "search_history_update_own"
    ON public.search_history FOR UPDATE
    TO authenticated
    USING ((SELECT auth.uid()) = user_id)
    WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "search_history_delete_own"
    ON public.search_history FOR DELETE
    TO authenticated
    USING ((SELECT auth.uid()) = user_id);
