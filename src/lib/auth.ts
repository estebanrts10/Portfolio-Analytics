// src/lib/auth.ts
import type { NextApiRequest, NextApiResponse } from "next";

type SupabaseUser = {
    id: string;
    email?: string;
};

async function getSupabaseUserFromToken(accessToken: string): Promise<SupabaseUser | null> {
    const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anon =
        process.env.SUPABASE_ANON_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

    if (!url || !anon) throw new Error("Missing SUPABASE_URL and/or Supabase anon publishable key");

    const resp = await fetch(`${url}/auth/v1/user`, {
        headers: {
            Authorization: `Bearer ${accessToken}`,
            apikey: anon,
        },
    });

    if (!resp.ok) return null;
    return (await resp.json()) as SupabaseUser;
}

export async function requireUser(req: NextApiRequest, res: NextApiResponse) {
    const auth = req.headers.authorization || "";
    const token = auth.startsWith("Bearer ") ? auth.slice("Bearer ".length) : "";

    if (!token) {
        res.status(401).json({ error: "Missing Authorization Bearer token" });
        return null;
    }

    const user = await getSupabaseUserFromToken(token);
    if (!user) {
        res.status(401).json({ error: "Invalid token" });
        return null;
    }

    const allowed = (process.env.ALLOWED_EMAIL || process.env.NEXT_PUBLIC_ALLOWED_EMAIL || "")
        .trim()
        .toLowerCase();

    if (allowed && (user.email || "").trim().toLowerCase() !== allowed) {
        res.status(403).json({ error: "Forbidden" });
        return null;
    }

    return user; // { id, email }
}
