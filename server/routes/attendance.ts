import crypto from "node:crypto";
import { Router } from "express";
import bcrypt from "bcryptjs";
import { requireAuth } from "../middleware/requireAuth";
import { getServerSupabase } from "../lib/supabase";

const router = Router();
const QR_LIFETIME_MS = 10 * 60 * 1000;
const PIN_LIFETIME_MS = 8 * 1000;

type ActivePin = {
  value: string;
  expiresAt: string;
};

const activePins = new Map<string, ActivePin>();
const activeQrTokens = new Map<string, ActivePin>();

function hash(value: string) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function randomToken() {
  return crypto.randomBytes(32).toString("hex");
}

function randomPin() {
  return crypto.randomInt(100000, 1000000).toString();
}

async function resetToQr(supabase: ReturnType<typeof getServerSupabase>, challengeId: string) {
  const qrToken = randomToken();
  const expiresAt = new Date(Date.now() + QR_LIFETIME_MS).toISOString();
  const placeholderPinHash = await bcrypt.hash(randomPin(), 12);
  const { data, error } = await supabase
    .from("attendance_challenges")
    .update({
      token_hash: hash(qrToken),
      pin_hash: placeholderPinHash,
      expires_at: expiresAt,
      used_at: null,
    })
    .eq("id", challengeId)
    .select("id, expires_at")
    .single();

  if (error) throw error;
  activeQrTokens.set(challengeId, { value: qrToken, expiresAt: data.expires_at });
  return { qrToken, expiresAt: data.expires_at };
}

router.post("/challenges", requireAuth, async (req, res) => {
  const sessionId = typeof req.body?.session_id === "string" ? req.body.session_id.trim() : "";

  if (!sessionId) {
    return res.status(400).json({ error: "session_id is required" });
  }

  if (!req.user_id) {
    return res.status(401).json({ error: "Authentication required" });
  }

  try {
    const supabase = getServerSupabase();
    const { data: session, error: sessionError } = await supabase
      .from("sessions")
      .select("id")
      .eq("id", sessionId)
      .maybeSingle();

    if (sessionError) {
      console.error("Failed to verify session:", sessionError);
      return res.status(500).json({ error: "Unable to verify session" });
    }

    if (!session) {
      return res.status(404).json({ error: "Session not found" });
    }

    const qrToken = randomToken();
    const expiresAt = new Date(Date.now() + QR_LIFETIME_MS).toISOString();
    const { data: challenge, error: insertError } = await supabase
      .from("attendance_challenges")
      .insert({
        session_id: sessionId,
        token_hash: hash(qrToken),
        pin_hash: await bcrypt.hash(randomPin(), 12),
        expires_at: expiresAt,
        used_at: null,
        created_by: req.user_id,
      })
      .select("id, expires_at")
      .single();

    if (insertError) {
      console.error("Failed to create attendance challenge:", insertError);
      return res.status(500).json({ error: "Unable to create attendance challenge" });
    }

    activeQrTokens.set(challenge.id, { value: qrToken, expiresAt: challenge.expires_at });
    return res.status(201).json({
      challenge: {
        id: challenge.id,
        qr_token: qrToken,
        expires_at: challenge.expires_at,
      },
    });
  } catch (error) {
    console.error("Attendance challenge error:", error);
    return res.status(500).json({ error: "Unable to create attendance challenge" });
  }
});

router.get("/challenges/:challengeId/status", requireAuth, async (req, res) => {
  if (!req.user_id) {
    return res.status(401).json({ error: "Authentication required" });
  }

  try {
    const supabase = getServerSupabase();
    const { data: challenge, error } = await supabase
      .from("attendance_challenges")
      .select("id, expires_at, used_at")
      .eq("id", req.params.challengeId)
      .eq("created_by", req.user_id)
      .maybeSingle();

    if (error) {
      console.error("Failed to read attendance challenge:", error);
      return res.status(500).json({ error: "Unable to read attendance challenge" });
    }

    if (!challenge) {
      return res.status(404).json({ error: "Challenge not found" });
    }

    const activePin = activePins.get(challenge.id);
    if (activePin) {
      if (new Date(activePin.expiresAt).getTime() <= Date.now()) {
        activePins.delete(challenge.id);
        const qr = await resetToQr(supabase, challenge.id);
        return res.json({ challenge: { id: challenge.id, phase: "qr", qr_token: qr.qrToken, expires_at: qr.expiresAt } });
      }

      return res.json({
        challenge: {
          id: challenge.id,
          phase: "pin",
          pin: activePin.value,
          expires_at: activePin.expiresAt,
        },
      });
    }

    const activeQr = activeQrTokens.get(challenge.id);
    if (!activeQr || new Date(activeQr.expiresAt).getTime() <= Date.now()) {
      const qr = await resetToQr(supabase, challenge.id);
      return res.json({ challenge: { id: challenge.id, phase: "qr", qr_token: qr.qrToken, expires_at: qr.expiresAt } });
    }

    return res.json({
      challenge: {
        id: challenge.id,
        phase: "qr",
        qr_token: activeQr.value,
        expires_at: activeQr.expiresAt,
      },
    });
  } catch (error) {
    console.error("Attendance challenge status error:", error);
    return res.status(500).json({ error: "Unable to read attendance challenge" });
  }
});

router.post("/challenges/scan", async (req, res) => {
  const qrToken = typeof req.body?.qr_token === "string" ? req.body.qr_token.trim() : "";

  if (!qrToken) {
    return res.status(400).json({ error: "qr_token is required" });
  }

  try {
    const supabase = getServerSupabase();
    const tokenHash = hash(qrToken);
    const { data: challenge, error: lookupError } = await supabase
      .from("attendance_challenges")
      .select("id, expires_at, used_at")
      .eq("token_hash", tokenHash)
      .maybeSingle();

    if (lookupError) {
      console.error("Failed to scan attendance challenge:", lookupError);
      return res.status(500).json({ error: "Unable to scan attendance challenge" });
    }

    if (!challenge || challenge.used_at || activePins.has(challenge.id)) {
      return res.status(410).json({ error: "QR code already used" });
    }

    if (new Date(challenge.expires_at).getTime() <= Date.now()) {
      return res.status(410).json({ error: "QR code expired" });
    }

    activeQrTokens.delete(challenge.id);
    const pin = randomPin();
    const pinExpiresAt = new Date(Date.now() + PIN_LIFETIME_MS).toISOString();
    const nextQrToken = randomToken();
    const { data: claimedChallenge, error: claimError } = await supabase
      .from("attendance_challenges")
      .update({
        token_hash: hash(nextQrToken),
        pin_hash: await bcrypt.hash(pin, 12),
        expires_at: pinExpiresAt,
      })
      .eq("id", challenge.id)
      .eq("token_hash", tokenHash)
      .is("used_at", null)
      .select("id")
      .maybeSingle();

    if (claimError) {
      console.error("Failed to activate attendance PIN:", claimError);
      return res.status(500).json({ error: "Unable to activate attendance PIN" });
    }

    if (!claimedChallenge) {
      return res.status(409).json({ error: "QR code already used" });
    }

    activePins.set(challenge.id, { value: pin, expiresAt: pinExpiresAt });
    return res.json({ challenge_id: challenge.id, pin, expires_at: pinExpiresAt });
  } catch (error) {
    console.error("Attendance challenge scan error:", error);
    return res.status(500).json({ error: "Unable to scan attendance challenge" });
  }
});

router.post("/challenges/verify", async (req, res) => {
  const challengeId = typeof req.body?.challenge_id === "string" ? req.body.challenge_id.trim() : "";
  const pin = typeof req.body?.pin === "string" ? req.body.pin.trim() : "";

  if (!challengeId || !pin) {
    return res.status(400).json({ error: "challenge_id and pin are required" });
  }

  try {
    const activePin = activePins.get(challengeId);
    if (!activePin || new Date(activePin.expiresAt).getTime() <= Date.now()) {
      activePins.delete(challengeId);
      return res.status(410).json({ error: "PIN expired" });
    }

    const supabase = getServerSupabase();
    const { data: challenge, error: lookupError } = await supabase
      .from("attendance_challenges")
      .select("id, pin_hash, used_at")
      .eq("id", challengeId)
      .maybeSingle();

    if (lookupError) {
      console.error("Failed to verify attendance PIN:", lookupError);
      return res.status(500).json({ error: "Unable to verify attendance PIN" });
    }

    if (!challenge || challenge.used_at || !(await bcrypt.compare(pin, challenge.pin_hash))) {
      return res.status(401).json({ error: "Invalid PIN" });
    }

    const { data: usedChallenge, error: consumeError } = await supabase
      .from("attendance_challenges")
      .update({ used_at: new Date().toISOString() })
      .eq("id", challenge.id)
      .eq("pin_hash", challenge.pin_hash)
      .is("used_at", null)
      .select("id")
      .maybeSingle();

    if (consumeError) {
      console.error("Failed to consume attendance PIN:", consumeError);
      return res.status(500).json({ error: "Unable to consume attendance PIN" });
    }

    if (!usedChallenge) {
      return res.status(409).json({ error: "PIN already used" });
    }

    activePins.delete(challengeId);
    const qr = await resetToQr(supabase, challengeId);
    return res.json({ success: true, next_qr_token: qr.qrToken, expires_at: qr.expiresAt });
  } catch (error) {
    console.error("Attendance PIN verification error:", error);
    return res.status(500).json({ error: "Unable to verify attendance PIN" });
  }
});

export default router;
