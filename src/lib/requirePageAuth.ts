// src/lib/requirePageAuth.ts
import { createServerSupabaseClient } from "@supabase/auth-helpers-nextjs";
import type { GetServerSidePropsContext } from "next";

export async function requirePageAuth(ctx: GetServerSidePropsContext) {
    const supabase = createServerSupabaseClient(ctx);
    const { data } = await supabase.auth.getUser();

    const user = data?.user;
    const allowedEmail = process.env.ALLOWED_EMAIL?.toLowerCase();
    console.log("AUTH DEBUG:", {
        allowedEmail: process.env.ALLOWED_EMAIL,
        userEmail: user?.email,
    });
    if (!user) {
        return { redirect: { destination: "/", permanent: false } };
    }

    // hard gate
    if (allowedEmail && user.email?.toLowerCase() !== allowedEmail) {
        // sign them out is optional; simplest is deny access
        return { redirect: { destination: "/", permanent: false } };
    }

    return { props: {} };
}
