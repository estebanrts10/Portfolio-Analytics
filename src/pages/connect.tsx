// src/pages/connect.tsx
import { useMemo, useState } from "react";
import { useRouter } from "next/router";
import {
    Box,
    Card,
    CardContent,
    Typography,
    Button,
    Alert,
    CircularProgress,
    Stack,
} from "@mui/material";
import { supabase } from "@/lib/supabaseClient";
import type { GetServerSideProps } from "next";
import { requirePageAuth } from "@/lib/requirePageAuth";

export default function ConnectPage() {
    const router = useRouter();
    const returned = useMemo(() => Object.keys(router.query || {}).length > 0, [router.query]);

    const [loading, setLoading] = useState(false);
    const [syncLoading, setSyncLoading] = useState(false);
    const [error, setError] = useState("");
    const [syncResult, setSyncResult] = useState<any>(null);

    async function handleConnect() {
        setError("");
        setLoading(true);
        try {
            const { data } = await supabase.auth.getSession();
            const token = data.session?.access_token;

            const resp = await fetch("/api/snaptrade/connect-link", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                },
            });
            const json = await resp.json();
            if (!resp.ok) throw new Error(json?.error || "Failed to create connect link");
            if (!json?.url) throw new Error("No connect URL returned");

            window.location.href = json.url;
        } catch (e: any) {
            setError(e?.message || "Error");
        } finally {
            setLoading(false);
        }
    }

    async function handleSync() {
        setError("");
        setSyncResult(null);
        setSyncLoading(true);
        try {
            const resp = await fetch("/api/snaptrade/sync", { method: "POST" });
            const json = await resp.json();
            if (!resp.ok) throw new Error(json?.error || "Sync failed");
            setSyncResult(json);
        } catch (e: any) {
            setError(e?.message || "Error");
        } finally {
            setSyncLoading(false);
        }
    }

    return (
        <Box sx={{ maxWidth: 720, mx: "auto", mt: 6, px: 2 }}>
            <Card>
                <CardContent>
                    <Typography variant="h5" sx={{ fontWeight: 700, mb: 1 }}>
                        Connect E*TRADE (via SnapTrade)
                    </Typography>

                    <Typography variant="body2" sx={{ mb: 3, opacity: 0.8 }}>
                        Conexión en modo <b>read-only</b> para sincronizar posiciones y movimientos.
                    </Typography>

                    <Stack spacing={2}>
                        {returned && (
                            <Alert severity="info">
                                Si acabas de terminar el flujo de conexión, dale <b>Sync now</b>.
                            </Alert>
                        )}

                        {error && <Alert severity="error">{error}</Alert>}

                        <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                            <Button
                                variant="contained"
                                onClick={handleConnect}
                                disabled={loading}
                                sx={{ minWidth: 220 }}
                            >
                                {loading ? (
                                    <>
                                        <CircularProgress size={18} sx={{ mr: 1 }} /> Abriendo…
                                    </>
                                ) : (
                                    "Connect E*TRADE"
                                )}
                            </Button>

                            <Button
                                variant="outlined"
                                onClick={handleSync}
                                disabled={syncLoading}
                                sx={{ minWidth: 220 }}
                            >
                                {syncLoading ? (
                                    <>
                                        <CircularProgress size={18} sx={{ mr: 1 }} /> Syncing…
                                    </>
                                ) : (
                                    "Sync now"
                                )}
                            </Button>

                            <Button
                                variant="text"
                                onClick={() => router.push("/dashboard")}
                                sx={{ minWidth: 160 }}
                            >
                                Dashboard
                            </Button>
                        </Stack>

                        {syncResult && (
                            <Alert severity="success">
                                Synced ✅ Accounts: {syncResult.accountsUpserted}, Positions:{" "}
                                {syncResult.positionsUpserted}, Activities:{" "}
                                {syncResult.activitiesUpserted}
                            </Alert>
                        )}
                    </Stack>
                </CardContent>
            </Card>
        </Box>
    );
}

// export const getServerSideProps: GetServerSideProps = async (ctx) => {
//     return await requirePageAuth(ctx);
// };
