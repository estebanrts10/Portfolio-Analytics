// src/pages/dashboard.tsx
import { useEffect, useMemo, useState } from "react";
import {
    Box,
    Card,
    CardContent,
    Typography,
    Stack,
    Button,
    Alert,
    CircularProgress,
    Table,
    TableHead,
    TableRow,
    TableCell,
    TableBody,
    Divider,
    TextField,
} from "@mui/material";
import type { GetServerSideProps } from "next";
import { requirePageAuth } from "@/lib/requirePageAuth";
import { supabaseBrowser } from "@/lib/supabaseClient";

const numFmt = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });

function formatMoney(v: number | null | undefined, currency?: string | null) {
    if (v == null || Number.isNaN(v)) return "—";
    const cur = currency || "USD";
    try {
        return new Intl.NumberFormat(undefined, {
            style: "currency",
            currency: cur,
            maximumFractionDigits: 2,
        }).format(v);
    } catch {
        return `${numFmt.format(v)} ${cur}`;
    }
}

export default function DashboardPage() {
    const supabase = useMemo(() => supabaseBrowser(), []);
    const [loading, setLoading] = useState(true);
    const [syncLoading, setSyncLoading] = useState(false);
    const [error, setError] = useState("");

    const [accounts, setAccounts] = useState<any[]>([]);
    const [latestSnapshots, setLatestSnapshots] = useState<any[]>([]);
    const [positions, setPositions] = useState<any[]>([]);
    const [activities, setActivities] = useState<any[]>([]);

    const [symbolFilter, setSymbolFilter] = useState("");

    const portfolioTotal = useMemo(() => {
        return latestSnapshots.reduce((sum, s) => sum + (Number(s.total_value) || 0), 0);
    }, [latestSnapshots]);

    async function loadData() {
        setError("");
        setLoading(true);
        try {
            const a = await supabase
                .from("broker_accounts")
                .select(
                    "id, account_name, account_type, currency, institution_name, last_synced_at",
                )
                .eq("provider", "snaptrade")
                .order("account_name", { ascending: true });

            if (a.error) throw new Error(a.error.message);
            setAccounts(a.data || []);

            const s = await supabase
                .from("account_snapshots")
                .select("account_id, snapshot_time, total_value, currency")
                .order("snapshot_time", { ascending: false })
                .limit(500);

            if (s.error) throw new Error(s.error.message);

            const map = new Map<string, any>();
            for (const row of s.data || []) {
                if (!map.has(row.account_id)) map.set(row.account_id, row);
            }
            setLatestSnapshots(Array.from(map.values()));

            const p = await supabase
                .from("positions_current")
                .select("symbol, name, quantity, market_value, currency, account_id, as_of")
                .order("symbol", { ascending: true })
                .limit(5000);

            if (p.error) throw new Error(p.error.message);
            setPositions(p.data || []);

            const act = await supabase
                .from("account_activities")
                .select(
                    "trade_datetime, activity_type, symbol, quantity, price, net_amount, currency, description",
                )
                .order("trade_datetime", { ascending: false })
                .limit(200);

            if (act.error) throw new Error(act.error.message);
            setActivities(act.data || []);
        } catch (e: any) {
            setError(e?.message || "Failed to load data");
        } finally {
            setLoading(false);
        }
    }

    async function handleSyncNow() {
        setError("");
        setSyncLoading(true);
        try {
            const { data } = await supabase.auth.getSession();
            const token = data.session?.access_token;

            const resp = await fetch("/api/snaptrade/sync", {
                method: "POST",
                headers: { Authorization: `Bearer ${token}` },
            });
            const json = await resp.json();
            if (!resp.ok) throw new Error(json?.error || "Sync failed");
            await loadData();
        } catch (e: any) {
            setError(e?.message || "Sync error");
        } finally {
            setSyncLoading(false);
        }
    }

    useEffect(() => {
        loadData();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const positionsAgg = useMemo(() => {
        const m = new Map<string, any>();
        for (const row of positions) {
            const symbol = typeof row.symbol === "string" ? row.symbol.toUpperCase() : "";
            if (!symbol) continue;
            if (symbolFilter && !symbol.includes(symbolFilter.toUpperCase())) continue;

            const prev = m.get(symbol) || {
                symbol,
                name: row.name || null,
                quantity: 0,
                market_value: 0,
                currency: row.currency || "USD",
            };
            prev.quantity += Number(row.quantity) || 0;
            prev.market_value += Number(row.market_value) || 0;
            m.set(symbol, prev);
        }
        return Array.from(m.values()).sort((a, b) => a.symbol.localeCompare(b.symbol));
    }, [positions, symbolFilter]);

    if (loading) {
        return (
            <Box sx={{ display: "flex", justifyContent: "center", mt: 8 }}>
                <CircularProgress />
            </Box>
        );
    }

    return (
        <Box sx={{ maxWidth: 1100, mx: "auto", mt: 4, px: 2, pb: 8 }}>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2} alignItems="stretch">
                <Card sx={{ flex: 1 }}>
                    <CardContent>
                        <Typography variant="overline" sx={{ opacity: 0.7 }}>
                            Portfolio total (latest snapshots)
                        </Typography>
                        <Typography variant="h4" sx={{ fontWeight: 800, mt: 0.5 }}>
                            {formatMoney(portfolioTotal, latestSnapshots?.[0]?.currency)}
                        </Typography>
                        <Typography variant="body2" sx={{ opacity: 0.7, mt: 1 }}>
                            Sum of the most recent snapshot per account.
                        </Typography>

                        <Stack direction="row" spacing={2} sx={{ mt: 2 }}>
                            <Button
                                variant="contained"
                                onClick={handleSyncNow}
                                disabled={syncLoading}
                            >
                                {syncLoading ? (
                                    <>
                                        <CircularProgress size={18} sx={{ mr: 1 }} /> Syncing…
                                    </>
                                ) : (
                                    "Sync now"
                                )}
                            </Button>
                            <Button variant="outlined" onClick={loadData}>
                                Refresh view
                            </Button>
                            <Button variant="text" href="/connect">
                                Connection settings
                            </Button>
                        </Stack>

                        {error && (
                            <Alert severity="error" sx={{ mt: 2 }}>
                                {error}
                            </Alert>
                        )}
                    </CardContent>
                </Card>

                <Card sx={{ width: { xs: "100%", sm: 420 } }}>
                    <CardContent>
                        <Typography variant="h6" sx={{ fontWeight: 700, mb: 1 }}>
                            Accounts
                        </Typography>
                        <Divider sx={{ mb: 1.5 }} />
                        {accounts.length === 0 ? (
                            <Typography variant="body2" sx={{ opacity: 0.7 }}>
                                No accounts found. Go to Connect and link E*TRADE.
                            </Typography>
                        ) : (
                            <Stack spacing={1.2}>
                                {accounts.map((a) => (
                                    <Box key={a.id}>
                                        <Typography variant="body2" sx={{ fontWeight: 700 }}>
                                            {a.account_name || "Account"}
                                        </Typography>
                                        <Typography variant="caption" sx={{ opacity: 0.7 }}>
                                            {a.institution_name || "E*TRADE"} •{" "}
                                            {a.account_type || "—"} • {a.currency || "—"}
                                        </Typography>
                                    </Box>
                                ))}
                            </Stack>
                        )}
                    </CardContent>
                </Card>
            </Stack>

            <Stack direction={{ xs: "column", md: "row" }} spacing={2} sx={{ mt: 2 }}>
                <Card sx={{ flex: 1 }}>
                    <CardContent>
                        <Stack
                            direction="row"
                            justifyContent="space-between"
                            alignItems="center"
                            sx={{ mb: 1 }}
                        >
                            <Typography variant="h6" sx={{ fontWeight: 700 }}>
                                Positions (aggregated)
                            </Typography>
                            <TextField
                                size="small"
                                label="Filter symbol"
                                value={symbolFilter}
                                onChange={(e) => setSymbolFilter(e.target.value)}
                            />
                        </Stack>

                        <Table size="small">
                            <TableHead>
                                <TableRow>
                                    <TableCell>Symbol</TableCell>
                                    <TableCell>Name</TableCell>
                                    <TableCell align="right">Qty</TableCell>
                                    <TableCell align="right">Market Value</TableCell>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {positionsAgg.length === 0 ? (
                                    <TableRow>
                                        <TableCell colSpan={4} sx={{ opacity: 0.7 }}>
                                            No positions found.
                                        </TableCell>
                                    </TableRow>
                                ) : (
                                    positionsAgg.map((p) => (
                                        <TableRow key={p.symbol} hover>
                                            <TableCell sx={{ fontWeight: 700 }}>
                                                {p.symbol}
                                            </TableCell>
                                            <TableCell>{p.name || "—"}</TableCell>
                                            <TableCell align="right">
                                                {numFmt.format(p.quantity)}
                                            </TableCell>
                                            <TableCell align="right">
                                                {formatMoney(p.market_value, p.currency)}
                                            </TableCell>
                                        </TableRow>
                                    ))
                                )}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>

                <Card sx={{ flex: 1 }}>
                    <CardContent>
                        <Typography variant="h6" sx={{ fontWeight: 700, mb: 1 }}>
                            Recent activity
                        </Typography>
                        <Table size="small">
                            <TableHead>
                                <TableRow>
                                    <TableCell>Date</TableCell>
                                    <TableCell>Type</TableCell>
                                    <TableCell>Symbol</TableCell>
                                    <TableCell align="right">Qty</TableCell>
                                    <TableCell align="right">Price</TableCell>
                                    <TableCell align="right">Net</TableCell>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {activities.length === 0 ? (
                                    <TableRow>
                                        <TableCell colSpan={6} sx={{ opacity: 0.7 }}>
                                            No activities imported yet.
                                        </TableCell>
                                    </TableRow>
                                ) : (
                                    activities.map((a, idx) => (
                                        <TableRow key={`${a.trade_datetime || "na"}-${idx}`} hover>
                                            <TableCell>
                                                {a.trade_datetime
                                                    ? new Date(a.trade_datetime).toLocaleString()
                                                    : "—"}
                                            </TableCell>
                                            <TableCell>{a.activity_type || "—"}</TableCell>
                                            <TableCell sx={{ fontWeight: 700 }}>
                                                {a.symbol || "—"}
                                            </TableCell>
                                            <TableCell align="right">
                                                {a.quantity == null
                                                    ? "—"
                                                    : numFmt.format(Number(a.quantity))}
                                            </TableCell>
                                            <TableCell align="right">
                                                {a.price == null
                                                    ? "—"
                                                    : formatMoney(Number(a.price), a.currency)}
                                            </TableCell>
                                            <TableCell align="right">
                                                {a.net_amount == null
                                                    ? "—"
                                                    : formatMoney(Number(a.net_amount), a.currency)}
                                            </TableCell>
                                        </TableRow>
                                    ))
                                )}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            </Stack>
        </Box>
    );
}

// export const getServerSideProps: GetServerSideProps = async (ctx) => {
//     return await requirePageAuth(ctx);
// };
