// src/pages/index.tsx
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/router";
import { supabaseBrowser } from "@/lib/supabaseClient";
import { Box, Card, CardContent, Typography, TextField, Button, Alert, Stack } from "@mui/material";

export default function Home() {
    const router = useRouter();
    const supabase = useMemo(() => supabaseBrowser(), []);

    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [info, setInfo] = useState("");

    useEffect(() => {
        // If already logged in, go to dashboard
        supabase.auth.getSession().then(({ data }) => {
            if (data.session) router.replace("/dashboard");
        });

        const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
            if (session) router.replace("/dashboard");
        });

        return () => {
            sub.subscription.unsubscribe();
        };
    }, [router, supabase]);

    async function signUp() {
        setError("");
        setInfo("");
        setLoading(true);
        try {
            const { error } = await supabase.auth.signUp({ email, password });
            if (error) throw error;
            setInfo(
                "Cuenta creada. Si tienes confirmación por correo activada, revisa tu inbox. Si no, ya puedes iniciar sesión.",
            );
        } catch (e: any) {
            setError(e?.message || "Error creando cuenta");
        } finally {
            setLoading(false);
        }
    }

    async function signIn() {
        setError("");
        setInfo("");
        setLoading(true);
        try {
            const allowed = process.env.NEXT_PUBLIC_ALLOWED_EMAIL || "";
            if (email.toLowerCase().trim() !== allowed.toLowerCase().trim()) {
                setError("Access denied.");
                return;
            }
            const { error } = await supabase.auth.signInWithPassword({ email, password });
            if (error) throw error;
            router.push("/dashboard");
        } catch (e: any) {
            setError(e?.message || "Error iniciando sesión");
        } finally {
            setLoading(false);
        }
    }

    async function signOut() {
        await supabase.auth.signOut();
    }

    return (
        <Box sx={{ maxWidth: 520, mx: "auto", mt: 8, px: 2 }}>
            <Card>
                <CardContent>
                    <Typography variant="h5" sx={{ fontWeight: 800, mb: 1 }}>
                        Portfolio Analytics
                    </Typography>
                    <Typography variant="body2" sx={{ opacity: 0.75, mb: 3 }}>
                        Inicia sesión para conectar E*TRADE (SnapTrade read-only) y ver tu
                        dashboard.
                    </Typography>

                    {info && (
                        <Alert severity="info" sx={{ mb: 2 }}>
                            {info}
                        </Alert>
                    )}
                    {error && (
                        <Alert severity="error" sx={{ mb: 2 }}>
                            {error}
                        </Alert>
                    )}

                    <Stack spacing={2}>
                        <TextField
                            label="Email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            autoComplete="email"
                            fullWidth
                        />
                        <TextField
                            label="Password"
                            type="password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            autoComplete="current-password"
                            fullWidth
                        />

                        <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                            <Button
                                variant="contained"
                                onClick={signIn}
                                disabled={loading || !email || !password}
                                fullWidth
                            >
                                Entrar
                            </Button>
                        </Stack>

                        <Button variant="text" onClick={signOut}>
                            Cerrar sesión
                        </Button>
                    </Stack>
                </CardContent>
            </Card>
        </Box>
    );
}
