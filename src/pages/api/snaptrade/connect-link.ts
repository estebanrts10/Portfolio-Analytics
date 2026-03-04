// src/pages/api/snaptrade/connect-link.ts
import type { NextApiRequest, NextApiResponse } from "next";
import { supabaseAdmin } from "@/lib/supabaseServer";
import { requireUser } from "@/lib/auth";
import { registerUserIfNeeded, getConnectLink } from "@/lib/snaptrade";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const user = await requireUser(req, res);
  if (!user) return;

  const admin = supabaseAdmin();
  const redirectURI = process.env.SNAPTRADE_REDIRECT_URI!;
  if (!redirectURI) return res.status(500).json({ error: "Missing SNAPTRADE_REDIRECT_URI" });

  // Load broker profile
  const { data: profile, error } = await admin
    .from("app_user_broker_profiles")
    .select("*")
    .eq("owner_id", user.id)
    .maybeSingle();

  if (error) return res.status(500).json({ error: error.message });

  let snaptradeUserId = profile?.snaptrade_user_id as string | undefined;
  let snaptradeUserSecret = profile?.snaptrade_user_secret as string | undefined;

  // Create SnapTrade user if missing
  if (!snaptradeUserId || !snaptradeUserSecret) {
    // Recommended: userId should be immutable and non-email. Using Supabase user.id is perfect. :contentReference[oaicite:8]{index=8}
    const stUserId = snaptradeUserId ?? `supabase-${user.id}`;

    // If profile exists but secret is missing, you should rotate/re-register properly.
    // For first-time setup, register and store secret.
    const created = await registerUserIfNeeded(stUserId);

    snaptradeUserId = created.userId;
    snaptradeUserSecret = created.userSecret;

    // Upsert profile
    await admin.from("app_user_broker_profiles").upsert(
      {
        owner_id: user.id,
        snaptrade_user_id: snaptradeUserId,
        snaptrade_user_secret: snaptradeUserSecret,
      },
      { onConflict: "owner_id" }
    );
  }

  const link = await getConnectLink({
    userId: snaptradeUserId,
    userSecret: snaptradeUserSecret!,
    redirectURI,
  });

  return res.status(200).json({ url: link.redirectURI, sessionId: link.sessionId });
}