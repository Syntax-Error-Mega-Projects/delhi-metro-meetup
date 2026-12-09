import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const INDIAN_MOBILE_RE = /^[6-9]\d{9}$/;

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

function normalizeOptionalPhone(rawPhone: string): string {
  const trimmed = (rawPhone || "").trim();
  if (!trimmed) return "";
  const cleaned = trimmed.replace(/[\s\-().]+/g, "");
  const hasPlus = cleaned.startsWith("+");
  let digits = cleaned.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("0") && INDIAN_MOBILE_RE.test(digits.slice(1))) {
    digits = digits.slice(1);
  }
  if (digits.length === 10 && INDIAN_MOBILE_RE.test(digits)) {
    return `+91${digits}`;
  }
  if (digits.length === 12 && digits.startsWith("91") && INDIAN_MOBILE_RE.test(digits.slice(2))) {
    return `+${digits}`;
  }
  if (digits.length >= 10 && digits.length <= 15) {
    return hasPlus || digits.length > 10 ? `+${digits}` : digits;
  }
  throw new Error("Please enter a valid 10-digit mobile number or leave it blank.");
}

function maskEmail(email: string): string {
  const [local = "", domain = ""] = email.trim().split("@");
  if (!domain) return email;
  const prefix = local.length > 2 ? local.slice(0, 2) : local.slice(0, 1);
  return `${prefix}***@${domain}`;
}

function generateOtp(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(arr[0] % 1_000_000).padStart(6, "0");
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (str.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await importHmacKey(secret);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function signProofToken(
  secret: string,
  payload: { cid: string; purpose: string; email: string; exp: number }
): Promise<string> {
  const payloadBytes = new TextEncoder().encode(JSON.stringify(payload));
  const payloadB64 = toBase64Url(payloadBytes);
  const key = await importHmacKey(secret);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payloadB64));
  return `${payloadB64}.${toBase64Url(new Uint8Array(sig))}`;
}

async function verifyProofToken(
  secret: string,
  token: string
): Promise<{ cid: string; purpose: string; email: string; exp: number } | null> {
  try {
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const [payloadB64, sigB64] = parts;
    const key = await importHmacKey(secret);
    const sigBytes = fromBase64Url(sigB64);
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes,
      new TextEncoder().encode(payloadB64)
    );
    if (!valid) return null;
    const decoded = JSON.parse(new TextDecoder().decode(fromBase64Url(payloadB64)));
    if (!decoded?.exp || decoded.exp < Math.floor(Date.now() / 1000)) return null;
    return decoded;
  } catch {
    return null;
  }
}

async function sendEmailViaResend(
  toEmail: string,
  otpCode: string,
  purpose: string
): Promise<void> {
  const apiKey = Deno.env.get("RESEND_API_KEY")?.trim();
  if (!apiKey) {
    throw new Error("Email OTP gateway is not configured (missing RESEND_API_KEY secret in Supabase).");
  }
  const fromEmail = Deno.env.get("RESEND_FROM")?.trim() || "Delhi Metro Meetup <onboarding@resend.dev>";
  const subjectLabel = purpose === "register" ? "Account Verification" : "Password Reset";

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      from: fromEmail,
      to: [toEmail],
      subject: `Delhi-NCR Metro Meetup ${subjectLabel} OTP: ${otpCode}`,
      html: `<div style="font-family:Inter,Arial,sans-serif;max-width:460px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:16px"><h2 style="margin:0 0 8px;color:#4f46e5">Delhi-NCR Metro Meetup</h2><p style="margin:0 0 16px;color:#334155;font-size:14px">Use this 6-digit OTP to complete your ${subjectLabel.toLowerCase()}:</p><div style="font-size:28px;font-weight:800;letter-spacing:8px;color:#0f172a;background:#f5f3ff;border:1px solid #ddd6fe;border-radius:12px;padding:14px 20px;text-align:center">${otpCode}</div><p style="margin:16px 0 0;color:#64748b;font-size:12px">Valid for 10 minutes. If you did not request this code, you can ignore this email.</p></div>`,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    let msg = `Resend email delivery failed (${res.status})`;
    try {
      const parsed = JSON.parse(errText);
      if (parsed?.message) msg = `Email delivery failed: ${parsed.message}`;
    } catch {
      // keep fallback
    }
    throw new Error(msg);
  }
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
  if (!supabaseUrl || !secretKey) {
    return jsonResponse({ detail: "Server authentication configuration error." }, 500);
  }

  const supabaseAdmin = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const body = await req.json();
    const action = String(body?.action || "");

    if (action === "request_otp") {
      const purpose = String(body?.purpose || "register").trim().toLowerCase();
      if (purpose !== "register" && purpose !== "reset_password") {
        return jsonResponse({ detail: "Invalid OTP purpose." }, 400);
      }

      const normEmail = String(body?.email || "").trim().toLowerCase();
      if (!EMAIL_RE.test(normEmail)) {
        return jsonResponse({ detail: "Please enter a valid email address." }, 400);
      }

      let normPhone = "";
      try {
        normPhone = normalizeOptionalPhone(String(body?.phone || ""));
      } catch (err: any) {
        return jsonResponse({ detail: err?.message || "Invalid mobile number." }, 400);
      }

      if (purpose === "register") {
        const { data: emailMatch } = await supabaseAdmin
          .from("profiles")
          .select("id")
          .ilike("email", normEmail)
          .limit(1);
        if (emailMatch && emailMatch.length > 0) {
          return jsonResponse({ detail: "An account with this email already exists." }, 409);
        }

        if (normPhone) {
          const { data: phoneMatch } = await supabaseAdmin
            .from("profiles")
            .select("id")
            .eq("phone", normPhone)
            .limit(1);
          if (phoneMatch && phoneMatch.length > 0) {
            return jsonResponse({ detail: "An account with this mobile number already exists." }, 409);
          }
        }
      } else {
        const { data: existingProfile } = await supabaseAdmin
          .from("profiles")
          .select("id")
          .ilike("email", normEmail)
          .maybeSingle();
        if (!existingProfile) {
          return jsonResponse({ detail: "No account found with this email address." }, 404);
        }
      }

      if (!Deno.env.get("RESEND_API_KEY")?.trim()) {
        return jsonResponse(
          { detail: "Email OTP gateway secret (RESEND_API_KEY) is not configured yet in Supabase." },
          503
        );
      }

      const challengeId = crypto.randomUUID();
      const emailOtp = generateOtp();
      const emailHash = await hmacHex(secretKey, `${challengeId}:email:${emailOtp}`);
      const expiresAtIso = new Date(Date.now() + 10 * 60 * 1000).toISOString();

      const { error: insertErr } = await supabaseAdmin.from("otp_challenges").insert({
        id: challengeId,
        purpose,
        email: normEmail,
        phone: normPhone,
        email_code_hash: emailHash,
        phone_code_hash: "",
        expires_at: expiresAtIso,
      });
      if (insertErr) {
        return jsonResponse({ detail: "Failed to initialize verification challenge." }, 500);
      }

      try {
        await sendEmailViaResend(normEmail, emailOtp, purpose);
      } catch (deliveryErr: any) {
        await supabaseAdmin.from("otp_challenges").delete().eq("id", challengeId);
        return jsonResponse(
          { detail: deliveryErr?.message || "Failed to send verification email." },
          502
        );
      }

      const maskedEmail = maskEmail(normEmail);
      return jsonResponse({
        challenge_id: challengeId,
        expires_in_seconds: 600,
        delivery_mode: "live",
        delivery_note: `6-digit OTP sent to ${maskedEmail}. Check your email inbox (or spam folder).`,
        masked_email: maskedEmail,
      });
    }

    if (action === "verify_otp") {
      const challengeId = String(body?.challenge_id || "").trim();
      const emailOtp = String(body?.email_otp || "").trim();
      if (!challengeId) {
        return jsonResponse({ detail: "Verification session missing." }, 400);
      }

      const { data: challenge, error: fetchErr } = await supabaseAdmin
        .from("otp_challenges")
        .select("*")
        .eq("id", challengeId)
        .maybeSingle();
      if (fetchErr || !challenge) {
        return jsonResponse(
          { detail: "Verification session not found. Please request a new OTP." },
          404
        );
      }
      if (challenge.consumed_at) {
        return jsonResponse(
          { detail: "Verification challenge already used. Please request a new OTP." },
          400
        );
      }
      if (new Date(challenge.expires_at).getTime() < Date.now()) {
        return jsonResponse(
          { detail: "OTP expired after 10 minutes. Please resend OTP." },
          400
        );
      }
      if (Number(challenge.attempts) >= 5) {
        return jsonResponse(
          { detail: "Too many incorrect OTP attempts. Please request a new Email OTP." },
          429
        );
      }

      const candidateEmailHash = await hmacHex(secretKey, `${challengeId}:email:${emailOtp}`);
      const emailOk = timingSafeEqualStr(candidateEmailHash, challenge.email_code_hash);

      if (!emailOk) {
        const nextAttempts = Number(challenge.attempts) + 1;
        await supabaseAdmin
          .from("otp_challenges")
          .update({ attempts: nextAttempts })
          .eq("id", challengeId);
        const remaining = Math.max(0, 5 - nextAttempts);
        return jsonResponse(
          {
            detail: `Email OTP is incorrect. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`,
          },
          remaining === 0 ? 429 : 400
        );
      }

      await supabaseAdmin
        .from("otp_challenges")
        .update({ verified_at: new Date().toISOString() })
        .eq("id", challengeId);

      const proofToken = await signProofToken(secretKey, {
        cid: challengeId,
        purpose: challenge.purpose,
        email: challenge.email,
        exp: Math.floor(Date.now() / 1000) + 900,
      });

      return jsonResponse({
        verification_token: proofToken,
        purpose: challenge.purpose,
        email: challenge.email,
        verified: true,
      });
    }

    if (action === "complete_register") {
      const name = String(body?.name || "").trim();
      const normEmail = String(body?.email || "").trim().toLowerCase();
      const password = String(body?.password || "");
      const homeStationId = String(body?.home_station_id || "").trim();
      const verificationToken = String(body?.verification_token || "");

      if (!name) return jsonResponse({ detail: "Full name cannot be empty." }, 400);
      if (!EMAIL_RE.test(normEmail)) return jsonResponse({ detail: "Please enter a valid email address." }, 400);
      if (password.length < 6) return jsonResponse({ detail: "Password must be at least 6 characters." }, 400);

      let normPhone = "";
      try {
        normPhone = normalizeOptionalPhone(String(body?.phone || ""));
      } catch (err: any) {
        return jsonResponse({ detail: err?.message || "Invalid mobile number." }, 400);
      }

      const proof = await verifyProofToken(secretKey, verificationToken);
      if (!proof || proof.purpose !== "register" || proof.email !== normEmail) {
        return jsonResponse(
          { detail: "Please verify your Email OTP before creating your account." },
          403
        );
      }

      const { data: consumed } = await supabaseAdmin
        .from("otp_challenges")
        .update({ consumed_at: new Date().toISOString() })
        .eq("id", proof.cid)
        .is("consumed_at", null)
        .not("verified_at", "is", null)
        .select("id")
        .maybeSingle();
      if (!consumed) {
        return jsonResponse(
          { detail: "OTP verification expired or already used. Please request a fresh OTP." },
          403
        );
      }

      const { data: created, error: createUserErr } = await supabaseAdmin.auth.admin.createUser({
        email: normEmail,
        password,
        email_confirm: true,
        user_metadata: { name, phone: normPhone, home_station_id: homeStationId },
      });
      if (createUserErr || !created?.user) {
        return jsonResponse(
          { detail: createUserErr?.message || "An account with this email already exists." },
          409
        );
      }

      const { data: profile, error: profErr } = await supabaseAdmin
        .from("profiles")
        .insert({
          id: created.user.id,
          name,
          email: normEmail,
          phone: normPhone,
          home_station_id: homeStationId,
          email_verified: true,
          phone_verified: false,
        })
        .select("*")
        .single();

      if (profErr) {
        await supabaseAdmin.auth.admin.deleteUser(created.user.id);
        return jsonResponse(
          { detail: "An account with this email or mobile number already exists." },
          409
        );
      }

      return jsonResponse({ ok: true, user: profile }, 201);
    }

    if (action === "complete_reset") {
      const normEmail = String(body?.email || "").trim().toLowerCase();
      const newPassword = String(body?.new_password || "");
      const verificationToken = String(body?.verification_token || "");
      if (!EMAIL_RE.test(normEmail)) return jsonResponse({ detail: "Please enter a valid email address." }, 400);
      if (newPassword.length < 6) return jsonResponse({ detail: "New password must be at least 6 characters." }, 400);

      const proof = await verifyProofToken(secretKey, verificationToken);
      if (!proof || proof.purpose !== "reset_password" || proof.email !== normEmail) {
        return jsonResponse(
          { detail: "Please verify your Email OTP before resetting your password." },
          403
        );
      }

      const { data: consumed } = await supabaseAdmin
        .from("otp_challenges")
        .update({ consumed_at: new Date().toISOString() })
        .eq("id", proof.cid)
        .is("consumed_at", null)
        .not("verified_at", "is", null)
        .select("id")
        .maybeSingle();
      if (!consumed) {
        return jsonResponse(
          { detail: "OTP verification expired or already used. Please request a fresh OTP." },
          403
        );
      }

      const { data: profile } = await supabaseAdmin
        .from("profiles")
        .select("id")
        .ilike("email", normEmail)
        .maybeSingle();
      if (!profile) {
        return jsonResponse({ detail: "User account not found." }, 404);
      }

      const { error: updErr } = await supabaseAdmin.auth.admin.updateUserById(profile.id, {
        password: newPassword,
      });
      if (updErr) {
        return jsonResponse({ detail: updErr.message || "Failed to update password." }, 500);
      }

      return jsonResponse({ ok: true });
    }

    return jsonResponse({ detail: "Unsupported action." }, 400);
  } catch (err: any) {
    return jsonResponse({ detail: err?.message || "Unexpected authentication server error." }, 500);
  }
});
