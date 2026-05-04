import { createContext, useContext, useState, useEffect, useCallback, useRef, type ReactNode } from "react";

interface AuthContextType {
    isAuthenticated: boolean;
    isLoading: boolean;
    login: (username: string, password: string) => Promise<{ success: boolean; message?: string }>;
    logout: () => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

const TOKEN_KEY = "seaweed_auth_token";

// Refresh token every 50 minutes (server token expires in 60 minutes)
const TOKEN_REFRESH_INTERVAL_MS = 50 * 60 * 1000;

export function getAuthToken(): string | null {
    return localStorage.getItem(TOKEN_KEY);
}

export function AuthProvider({ children }: { children: ReactNode }) {
    const [isAuthenticated, setIsAuthenticated] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const refreshTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

    // Silent token refresh — called periodically to keep the session alive
    const silentRefresh = useCallback(async () => {
        const token = getAuthToken();
        if (!token) return;

        try {
            const res = await fetch("/api/auth/refresh", {
                method: "POST",
                headers: { Authorization: `Bearer ${token}` },
            });

            if (res.ok) {
                const data = await res.json();
                if (data.token) {
                    localStorage.setItem(TOKEN_KEY, data.token);
                }
            } else {
                // Token already expired or invalid — force logout
                localStorage.removeItem(TOKEN_KEY);
                setIsAuthenticated(false);
                window.location.href = "/login";
            }
        } catch (err) {
            console.error("[Auth] Token refresh error:", err);
        }
    }, []);

    // Start/stop the periodic silent refresh timer
    const startRefreshTimer = useCallback(() => {
        // Clear any existing timer
        if (refreshTimerRef.current) {
            clearInterval(refreshTimerRef.current);
        }
        // Refresh on interval
        refreshTimerRef.current = setInterval(silentRefresh, TOKEN_REFRESH_INTERVAL_MS);
    }, [silentRefresh]);

    const stopRefreshTimer = useCallback(() => {
        if (refreshTimerRef.current) {
            clearInterval(refreshTimerRef.current);
            refreshTimerRef.current = null;
        }
    }, []);

    // Verify token on mount
    useEffect(() => {
        const token = getAuthToken();
        if (!token) {
            setIsLoading(false);
            return;
        }

        fetch("/api/auth/verify", {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` },
        })
            .then((res) => {
                if (res.ok) {
                    setIsAuthenticated(true);
                } else {
                    localStorage.removeItem(TOKEN_KEY);
                }
            })
            .catch(() => {
                localStorage.removeItem(TOKEN_KEY);
            })
            .finally(() => {
                setIsLoading(false);
            });
    }, []);

    // Manage refresh timer based on authentication state
    useEffect(() => {
        if (isAuthenticated) {
            // Do an immediate refresh to extend the token from mount/login
            silentRefresh();
            startRefreshTimer();
        } else {
            stopRefreshTimer();
        }
        return () => stopRefreshTimer();
    }, [isAuthenticated, silentRefresh, startRefreshTimer, stopRefreshTimer]);

    const login = useCallback(async (username: string, password: string) => {
        try {
            const res = await fetch("/api/auth/login", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ username, password }),
            });

            if (res.ok) {
                const data = await res.json();
                localStorage.setItem(TOKEN_KEY, data.token);
                setIsAuthenticated(true);
                return { success: true };
            }

            const error = await res.json();
            return { success: false, message: error.message || "Login gagal" };
        } catch {
            return { success: false, message: "Tidak dapat terhubung ke server" };
        }
    }, []);

    const logout = useCallback(() => {
        stopRefreshTimer();
        localStorage.removeItem(TOKEN_KEY);
        setIsAuthenticated(false);
    }, [stopRefreshTimer]);

    return (
        <AuthContext.Provider value={{ isAuthenticated, isLoading, login, logout }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error("useAuth must be used within an AuthProvider");
    }
    return context;
}
