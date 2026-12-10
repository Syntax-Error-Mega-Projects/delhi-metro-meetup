import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function getSecretKey(): string {
  const raw = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed?.default) return String(parsed.default);
    } catch {
      // fall back to legacy env var
    }
  }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}

function getPublishableKey(secretFallback: string): string {
  const raw = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed?.default) return String(parsed.default);
    } catch {
      // fall back to anon key
    }
  }
  return Deno.env.get("SUPABASE_ANON_KEY") || secretFallback;
}

function normalizeUsername(raw: unknown): { display: string; key: string } {
  const display = String(raw || "").trim().replace(/\s+/g, " ");
  const key = display.toLowerCase();
  if (display.length < 2 || display.length > 32) {
    throw new Error("Username must be between 2 and 32 characters.");
  }
  if (!/^[a-zA-Z0-9._\- ]+$/.test(display)) {
    throw new Error("Username can contain letters, numbers, spaces, dots, hyphens, or underscores.");
  }
  return { display, key };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ detail: "Method not allowed." }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const secretKey = getSecretKey();
  const publishableKey = getPublishableKey(secretKey);
  if (!supabaseUrl || !secretKey) {
    return jsonResponse({ detail: "Server authentication configuration error." }, 500);
  }

  const supabaseAdmin = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const supabaseAuth = createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const body = await req.json();
    const action = String(body?.action || "");

    if (action === "register") {
      let clean: { display: string; key: string };
      try {
        clean = normalizeUsername(body?.username);
      } catch (err: any) {
        return jsonResponse({ detail: err?.message || "Invalid username." }, 400);
      }

      const password = String(body?.password || "");
      const homeStationId = String(body?.home_station_id || "").trim();
      if (password.length < 6) {
        return jsonResponse({ detail: "Password must be at least 6 characters." }, 400);
      }
      if (!homeStationId) {
        return jsonResponse({ detail: "Please select or auto-detect your nearest metro station." }, 400);
      }

      const { data: existing } = await supabaseAdmin
        .from("profiles")
        .select("id")
        .eq("username", clean.key)
        .limit(1);
      if (existing && existing.length > 0) {
        return jsonResponse(
          { detail: `Username "${clean.display}" is already taken. Please choose another.` },
          409
        );
      }

      const syntheticEmail = `u_${crypto.randomUUID().replace(/-/g, "")}@metro.local`;
      const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
        email: syntheticEmail,
        password,
        email_confirm: true,
        user_metadata: {
          name: clean.display,
          username: clean.key,
          home_station_id: homeStationId,
        },
      });
      if (createErr || !created?.user) {
        return jsonResponse(
          { detail: createErr?.message || "Could not create account." },
          400
        );
      }

      const { data: profile, error: profErr } = await supabaseAdmin
        .from("profiles")
        .insert({
          id: created.user.id,
          name: clean.display,
          username: clean.key,
          email: syntheticEmail,
          phone: "",
          home_station_id: homeStationId,
          email_verified: false,
          phone_verified: false,
        })
        .select("*")
        .single();

      if (profErr) {
        await supabaseAdmin.auth.admin.deleteUser(created.user.id);
        return jsonResponse(
          { detail: `Username "${clean.display}" is already taken. Please choose another.` },
          409
        );
      }

      const { data: signInData, error: signInErr } = await supabaseAuth.auth.signInWithPassword({
        email: syntheticEmail,
        password,
      });
      if (signInErr || !signInData?.session) {
        return jsonResponse(
          { detail: "Account created, please log in with your username and password." },
          201
        );
      }

      return jsonResponse(
        {
          access_token: signInData.session.access_token,
          refresh_token: signInData.session.refresh_token,
          token_type: "bearer",
          user: profile,
        },
        201
      );
    }

    if (action === "login") {
      const rawIdentifier = String(body?.username || "").trim().replace(/\s+/g, " ");
      const normKey = rawIdentifier.toLowerCase();
      const password = String(body?.password || "");
      if (!normKey || !password) {
        return jsonResponse({ detail: "Please enter both username and password." }, 400);
      }

      const lookupCol = normKey.includes("@") ? "email" : "username";
      const { data: profile } = await supabaseAdmin
        .from("profiles")
        .select("*")
        .eq(lookupCol, normKey)
        .maybeSingle();

      if (!profile || !profile.email) {
        return jsonResponse({ detail: "Invalid username or password." }, 401);
      }

      const { data: signInData, error: signInErr } = await supabaseAuth.auth.signInWithPassword({
        email: profile.email,
        password,
      });
      if (signInErr || !signInData?.session) {
        return jsonResponse({ detail: "Invalid username or password." }, 401);
      }

      return jsonResponse({
        access_token: signInData.session.access_token,
        refresh_token: signInData.session.refresh_token,
        token_type: "bearer",
        user: profile,
      });
    }

    return jsonResponse({ detail: "Unsupported action." }, 400);
  } catch (err: any) {
    return jsonResponse({ detail: err?.message || "Unexpected server error." }, 500);
  }
});
