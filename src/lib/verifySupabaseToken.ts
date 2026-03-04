// src/lib/verifySupabaseToken.ts
type SupabaseUser = {
    id: string;
    email?: string;
};

export async function verifySupabaseToken(accessToken: string): Promise<SupabaseUser | null> {
    const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anon =
        process.env.SUPABASE_ANON_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

    if (!url || !anon) throw new Error("Missing SUPABASE_URL and/or anon publishable key");

    const resp = await fetch(`${url}/auth/v1/user`, {
        headers: {
            Authorization: `Bearer ${accessToken}`,
            apikey: anon,
        },
    });

    if (!resp.ok) return null;
    return (await resp.json()) as SupabaseUser;
}
