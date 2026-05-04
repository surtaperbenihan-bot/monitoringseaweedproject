import { useEffect, useRef, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";

const IDLE_TIMEOUT_MS = 60 * 60 * 1000; // 60 minutes
const WARNING_BEFORE_MS = 5 * 60 * 1000; // Show warning 5 minutes before logout

const ACTIVITY_EVENTS = [
  "mousemove",
  "mousedown",
  "keypress",
  "keydown",
  "scroll",
  "touchstart",
  "click",
] as const;

export function useIdleTimeout() {
  const { isAuthenticated, logout } = useAuth();
  const { toast } = useToast();
  const logoutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const warningTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasWarnedRef = useRef(false);

  const handleLogout = useCallback(() => {
    logout();
    window.location.href = "/login";
  }, [logout]);

  const resetTimers = useCallback(() => {
    // Clear existing timers
    if (logoutTimerRef.current) clearTimeout(logoutTimerRef.current);
    if (warningTimerRef.current) clearTimeout(warningTimerRef.current);
    hasWarnedRef.current = false;

    // Set warning timer (5 minutes before logout)
    warningTimerRef.current = setTimeout(() => {
      hasWarnedRef.current = true;
      toast({
        title: "⚠️ Sesi akan berakhir",
        description: "Anda akan otomatis logout dalam 5 menit karena tidak ada aktivitas. Lakukan aktivitas apapun untuk tetap login.",
        duration: 30000, // Show for 30 seconds
      });
    }, IDLE_TIMEOUT_MS - WARNING_BEFORE_MS);

    // Set logout timer
    logoutTimerRef.current = setTimeout(() => {
      toast({
        title: "🔒 Sesi berakhir",
        description: "Anda telah otomatis logout karena tidak ada aktivitas selama 1 jam.",
        duration: 10000,
      });
      handleLogout();
    }, IDLE_TIMEOUT_MS);
  }, [toast, handleLogout]);

  useEffect(() => {
    if (!isAuthenticated) return;

    // Initialize timers
    resetTimers();

    // Reset on user activity
    const handleActivity = () => {
      resetTimers();
    };

    for (const event of ACTIVITY_EVENTS) {
      window.addEventListener(event, handleActivity, { passive: true });
    }

    return () => {
      // Cleanup
      if (logoutTimerRef.current) clearTimeout(logoutTimerRef.current);
      if (warningTimerRef.current) clearTimeout(warningTimerRef.current);

      for (const event of ACTIVITY_EVENTS) {
        window.removeEventListener(event, handleActivity);
      }
    };
  }, [isAuthenticated, resetTimers]);
}
