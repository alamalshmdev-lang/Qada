import crypto from "node:crypto";
import { Router } from "express";
import bcrypt from "bcryptjs";
import { requireAuth } from "../middleware/requireAuth";
import { getServerSupabase } from "../lib/supabase";

const router = Router();
const CHALLENGE_LIFETIME_MS = 10 * 60 * 1000;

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

    const qrToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(qrToken).digest("hex");
    const pin = crypto.randomInt(1000, 10000).toString();
    const pinHash = await bcrypt.hash(pin, 12);
    const expiresAt = new Date(Date.now() + CHALLENGE_LIFETIME_MS).toISOString();

    const { data: challenge, error: insertError } = await supabase
      .from("attendance_challenges")
      .insert({
        session_id: sessionId,
        token_hash: tokenHash,
        pin_hash: pinHash,
        expires_at: expiresAt,
        used_at: null,
        created_by: req.user_id,
      })
      .select("id, expires_at, used_at")
      .single();

    if (insertError) {
      console.error("Failed to create attendance challenge:", insertError);
      return res.status(500).json({ error: "Unable to create attendance challenge" });
    }

    return res.status(201).json({
      challenge: {
        id: challenge.id,
        qr_token: qrToken,
        pin,
        expires_at: challenge.expires_at,
      },
    });
  } catch (error) {
    console.error("Attendance challenge error:", error);
    return res.status(500).json({ error: "Unable to create attendance challenge" });
  }
});

export default router;
