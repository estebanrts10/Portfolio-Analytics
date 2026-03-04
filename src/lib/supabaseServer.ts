// src/lib/supabaseServer.ts
import { createClient } from "@supabase/supabase-js";

export function supabaseAdmin() {
    const url = process.env.SUPABASE_URL!;
    const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY!;

    // service_role bypasses RLS: server-only. Never expose to browser.
    // Supabase docs: service_role is privileged and must be kept secret. :contentReference[oaicite:1]{index=1}
    return createClient(url, serviceRole, {
        auth: { persistSession: false, autoRefreshToken: false },
    });
}
