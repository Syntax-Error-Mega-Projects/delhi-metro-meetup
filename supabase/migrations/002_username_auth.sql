ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS username TEXT NOT NULL DEFAULT '';

CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_lower_uidx
    ON public.profiles (LOWER(username))
    WHERE username <> '';
