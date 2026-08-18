import crypto from "node:crypto";
import { Router } from "express";
import jwt from "jsonwebtoken";
import { getServerSupabase } from "../lib/supabase";

const router = Router();

router.post("/login", async (req, res) => {
  const cin = typeof req.body?.cin === "string" ? req.body.cin.trim().toUpperCase() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const firstName = typeof req.body?.firstName === "string" ? req.body.firstName.trim() : "";
  const lastName = typeof req.body?.lastName === "string" ? req.body.lastName.trim() : "";
  const secret = process.env.JWT_SECRET;

  if (!cin || !password || !firstName || !lastName) {
    return res.status(400).json({ error: "All login fields are required", data: null });
  }

  try {
    const supabase = getServerSupabase();
    const { data: chef, error } = await supabase
      .from("user_chefs")
      .select("*")
      .eq("cin", cin)
      .maybeSingle();

    if (error || !chef) {
      return res.status(401).json({ error: "CIN ou mot de passe incorrect", data: null });
    }

    const passwordHash = crypto.createHash("sha256").update(password).digest("hex");

    if (chef.password_hash !== passwordHash) {
      return res.status(401).json({ error: "CIN ou mot de passe incorrect", data: null });
    }

    if (
      typeof chef.first_name !== "string" ||
      typeof chef.last_name !== "string" ||
      chef.first_name.trim().toLowerCase() !== firstName.toLowerCase() ||
      chef.last_name.trim().toLowerCase() !== lastName.toLowerCase()
    ) {
      return res.status(401).json({ error: "Le nom ou le prénom ne correspond pas au CIN", data: null });
    }

    const { password_hash: _passwordHash, ...safeChef } = chef;
    let token: string | null = null;

    if (secret) {
      try {
        token = jwt.sign({ user_id: String(chef.id) }, secret, { expiresIn: "12h" });
      } catch (error) {
        console.error("JWT creation failed:", error);
      }
    }

    return res.json({ error: null, data: safeChef, token });
  } catch (error) {
    console.error("Chef login error:", error);
    return res.status(500).json({ error: "Erreur lors de la connexion", data: null });
  }
});

export default router;
