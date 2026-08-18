import { Router } from "express";
import { requireAuth } from "../middleware/requireAuth";
import { getServerSupabase } from "../lib/supabase";

const router = Router();

router.post("/", requireAuth, async (req, res) => {
  const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
  const dateTime = typeof req.body?.date_time === "string" ? req.body.date_time.trim() : "";
  const date = typeof req.body?.date === "string" ? req.body.date.trim() : dateTime;
  const location = typeof req.body?.location === "string" ? req.body.location.trim() : "";
  const targetAudience = typeof req.body?.target_audience === "string" ? req.body.target_audience.trim() : "";
  const objective = typeof req.body?.objective === "string" ? req.body.objective.trim() : "";
  const methodology = typeof req.body?.methodology === "string" ? req.body.methodology.trim() : "";
  const logos = Array.isArray(req.body?.logos)
    ? req.body.logos.filter((logo: unknown): logo is string => typeof logo === "string")
    : [];

  if (!title || !date || !location) {
    return res.status(400).json({ error: "Le titre, la date et le lieu sont obligatoires" });
  }

  try {
    const supabase = getServerSupabase();
    const { data, error } = await supabase
      .from("sessions")
      .insert({
        title,
        date,
        date_time: dateTime,
        location,
        target_audience: targetAudience,
        objective,
        methodology,
        logos,
      })
      .select("*")
      .single();

    if (error) {
      console.error("Failed to save session:", {
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
      });
      return res.status(500).json({ error: "Impossible d'enregistrer la séance" });
    }

    return res.status(201).json({ data });
  } catch (error) {
    console.error("Session save error:", error);
    return res.status(500).json({ error: "Impossible d'enregistrer la séance" });
  }
});

export default router;
