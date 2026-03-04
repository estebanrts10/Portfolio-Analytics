// src/pages/api/snaptrade/sync.ts
import type { NextApiRequest, NextApiResponse } from "next";
import { supabaseAdmin } from "@/lib/supabaseServer";
import { requireUser } from "@/lib/auth";
import { listAccounts, getHoldings, getAccountActivitiesAllPages } from "@/lib/snaptrade";

function safeNum(v: any): number | null {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
    if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

    const user = await requireUser(req, res);
    if (!user) return;

    const admin = supabaseAdmin();

    // Get SnapTrade credentials for this owner
    const { data: profile, error: pErr } = await admin
        .from("app_user_broker_profiles")
        .select("snaptrade_user_id, snaptrade_user_secret")
        .eq("owner_id", user.id)
        .single();

    if (pErr) return res.status(500).json({ error: pErr.message });
    if (!profile?.snaptrade_user_id || !profile?.snaptrade_user_secret) {
        return res.status(400).json({ error: "SnapTrade not connected yet" });
    }

    const snaptradeUserId = profile.snaptrade_user_id as string;
    const snaptradeUserSecret = profile.snaptrade_user_secret as string;

    // 1) Accounts (cached daily unless you have realtime) :contentReference[oaicite:9]{index=9}
    const accounts = await listAccounts(snaptradeUserId, snaptradeUserSecret);

    let accountsUpserted = 0;
    let positionsUpserted = 0;
    let activitiesUpserted = 0;

    // Upsert accounts
    for (const acct of accounts as any[]) {
        const up = await admin.from("broker_accounts").upsert(
            {
                owner_id: user.id,
                provider: "snaptrade",
                snaptrade_account_id: acct.id,
                snaptrade_connection_id: acct.brokerage_authorization,
                account_name: acct.name ?? null,
                account_type: acct.type ?? null,
                currency: acct.currency ?? null,
                institution_name: acct.institution_name ?? null,
                last_synced_at: new Date().toISOString(),
            },
            { onConflict: "owner_id,provider,snaptrade_account_id" },
        );

        if (up.error) return res.status(500).json({ error: up.error.message });
        accountsUpserted += 1;
    }

    const nowIso = new Date().toISOString();

    // 2) For each account: holdings + activities + snapshot
    for (const acct of accounts as any[]) {
        // find internal account id
        const { data: acctRow, error: aErr } = await admin
            .from("broker_accounts")
            .select("id")
            .eq("owner_id", user.id)
            .eq("provider", "snaptrade")
            .eq("snaptrade_account_id", acct.id)
            .single();

        if (aErr) return res.status(500).json({ error: aErr.message });
        const internalAccountId = acctRow.id as string;

        // Holdings :contentReference[oaicite:10]{index=10}
        const holdings = await getHoldings({
            accountId: acct.id,
            userId: snaptradeUserId,
            userSecret: snaptradeUserSecret,
        });

        // Upsert positions_current
        const positions = (holdings as any)?.positions ?? [];
        for (const pos of positions) {
            const symbol =
                pos?.symbol?.symbol ?? pos?.symbol ?? pos?.ticker ?? pos?.security?.symbol ?? null;
            if (!symbol) continue;

            const upPos = await admin.from("positions_current").upsert(
                {
                    owner_id: user.id,
                    account_id: internalAccountId,
                    symbol: String(symbol).toUpperCase(),
                    name: pos?.symbol?.description ?? pos?.name ?? null,
                    asset_class: pos?.symbol?.type ?? pos?.asset_class ?? null,
                    quantity: safeNum(pos?.units ?? pos?.quantity) ?? 0,
                    cost_basis: safeNum(pos?.cost_basis),
                    avg_price: safeNum(pos?.average_price ?? pos?.avg_price),
                    market_value: safeNum(pos?.market_value),
                    currency: pos?.currency ?? (holdings as any)?.account?.currency ?? null,
                    as_of: nowIso,
                },
                { onConflict: "owner_id,account_id,symbol" },
            );

            if (upPos.error) return res.status(500).json({ error: upPos.error.message });
            positionsUpserted += 1;
        }

        // Snapshot (store totals if present; otherwise keep raw only)
        const accountSummary = (holdings as any)?.account ?? (holdings as any)?.balances ?? {};
        const totalValue =
            safeNum(accountSummary?.total_value) ??
            safeNum(accountSummary?.equity_value) ??
            safeNum(accountSummary?.portfolio_value);

        const cash =
            safeNum(accountSummary?.cash) ??
            safeNum(accountSummary?.cash_balance) ??
            safeNum(accountSummary?.available_cash);

        const snap = await admin.from("account_snapshots").upsert(
            {
                owner_id: user.id,
                account_id: internalAccountId,
                snapshot_time: nowIso,
                total_equity: totalValue,
                cash,
                total_value: totalValue,
                currency: acct.currency ?? null,
                raw: holdings,
            },
            { onConflict: "owner_id,account_id,snapshot_time" },
        );

        if (snap.error) return res.status(500).json({ error: snap.error.message });

        // Activities (transactions) :contentReference[oaicite:11]{index=11}
        const activities = await getAccountActivitiesAllPages({
            accountId: acct.id,
            userId: snaptradeUserId,
            userSecret: snaptradeUserSecret,
        });

        for (const act of activities) {
            const upAct = await admin.from("account_activities").upsert(
                {
                    owner_id: user.id,
                    account_id: internalAccountId,
                    provider: "snaptrade",
                    snaptrade_activity_id: act.id,
                    activity_type: act.type ?? act.activity_type ?? null,
                    symbol: (act.symbol ?? act.ticker ?? null)?.toString()?.toUpperCase?.() ?? null,
                    description: act.description ?? null,
                    trade_datetime: act.trade_date ?? act.trade_datetime ?? null,
                    settle_datetime: act.settlement_date ?? act.settle_datetime ?? null,
                    quantity: safeNum(act.units ?? act.quantity),
                    price: safeNum(act.price),
                    fees: safeNum(act.fees),
                    net_amount: safeNum(act.net_amount ?? act.amount),
                    currency: act.currency ?? acct.currency ?? null,
                    raw: act,
                },
                { onConflict: "owner_id,provider,snaptrade_activity_id" },
            );

            if (upAct.error) return res.status(500).json({ error: upAct.error.message });
            activitiesUpserted += 1;
        }
    }

    return res.status(200).json({
        ok: true,
        accountsUpserted,
        positionsUpserted,
        activitiesUpserted,
        syncedAt: nowIso,
    });
}
