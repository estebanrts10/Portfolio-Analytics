// src/lib/snaptrade.ts
import { Snaptrade } from "snaptrade-typescript-sdk";

function snaptradeClient() {
    const clientId = process.env.SNAPTRADE_CLIENT_ID!;
    const consumerKey = process.env.SNAPTRADE_CONSUMER_KEY!;
    // The SDK handles request signing internally.
    return new Snaptrade({ clientId, consumerKey });
}

/**
 * Registers a SnapTrade user and returns { userId, userSecret }.
 * SnapTrade: register endpoint generates a userSecret you must store securely. :contentReference[oaicite:2]{index=2}
 */
export async function registerUserIfNeeded(userId: string) {
    const snaptrade = snaptradeClient();

    // You can also call listUsers and check; simplest is to attempt register and handle "already exists".
    try {
        const resp = await snaptrade.authentication.registerSnapTradeUser({ userId });
        // SDK returns { userId, userSecret } (per SDK README)
        return { userId: resp.userId ?? userId, userSecret: resp.userSecret as string };
    } catch (e: any) {
        // If already exists, you DO NOT automatically have the secret.
        // In that case you must retrieve it from your DB (or rotate/reset flow).
        // So we rethrow with a clearer message.
        const msg = e?.message || "Failed to register SnapTrade user";
        throw new Error(
            `SnapTrade register failed (user may already exist). You must load userSecret from DB. Details: ${msg}`,
        );
    }
}

/**
 * Generates the Connection Portal link. URL expires in ~5 minutes. :contentReference[oaicite:3]{index=3}
 * connectionType: use "read" for view-only.
 */
export async function getConnectLink(params: {
    userId: string;
    userSecret: string;
    redirectURI: string;
}) {
    const snaptrade = snaptradeClient();
    const resp = await snaptrade.authentication.loginSnapTradeUser({
        userId: params.userId,
        userSecret: params.userSecret,
        connectionType: "read",
        redirectURI: params.redirectURI,
    });

    return { redirectURI: resp.redirectURI as string, sessionId: resp.sessionId as string };
}

/**
 * Lists all accounts for a user. (Cached daily unless your plan supports realtime.) :contentReference[oaicite:4]{index=4}
 */
export async function listAccounts(userId: string, userSecret: string) {
    const snaptrade = snaptradeClient();
    const resp = await snaptrade.accountInformation.listUserAccounts({ userId, userSecret });
    return resp; // array of accounts
}

/**
 * Gets holdings (positions, balances). :contentReference[oaicite:5]{index=5}
 */
export async function getHoldings(params: {
    accountId: string;
    userId: string;
    userSecret: string;
}) {
    const snaptrade = snaptradeClient();
    return await snaptrade.accountInformation.getUserHoldings({
        accountId: params.accountId,
        userId: params.userId,
        userSecret: params.userSecret,
    });
}

/**
 * Lists account activities (transactions). Paginated; default page size 1000. :contentReference[oaicite:6]{index=6}
 */
export async function getAccountActivitiesAllPages(params: {
    accountId: string;
    userId: string;
    userSecret: string;
    startDate?: string; // optional
    endDate?: string; // optional
}) {
    const snaptrade = snaptradeClient();

    const all: any[] = [];
    let page = 0;

    // SnapTrade activities uses pagination params; SDK names can vary across versions.
    // We'll implement a robust loop using "offset" style if available.
    // If your SDK uses "page" & "limit", adjust here.
    while (true) {
        const resp = await (snaptrade.accountInformation as any).getAccountActivities({
            accountId: params.accountId,
            userId: params.userId,
            userSecret: params.userSecret,
            // common patterns:
            page, // if supported
            limit: 1000,
            startDate: params.startDate,
            endDate: params.endDate,
        });

        const items = resp?.data ?? resp?.activities ?? resp ?? [];
        if (Array.isArray(items)) all.push(...items);

        // Break conditions (depends on SDK response shape)
        const hasNext =
            resp?.pagination?.hasNextPage ??
            resp?.hasNextPage ??
            (Array.isArray(items) && items.length === 1000);

        if (!hasNext) break;
        page += 1;

        // safety cap
        if (page > 50) break;
    }

    return all;
}
