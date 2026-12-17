import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { supabase } from "../lib/supabase";

const BOT_PATTERN = /bot|crawler|spider|crawling|slurp|facebookexternalhit|whatsapp|preview|headless|lighthouse|pagespeed|uptime|monitor/i;
const UUID_KEY = "bbc_visitor_v1";
const SESSION_KEY = "bbc_session_v1";

function uuid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0;
    return (c === "x" ? r : (r & 3 | 8)).toString(16);
  });
}

function storedId(storage: Storage, key: string): string {
  try {
    const current = storage.getItem(key);
    if (current && /^[0-9a-f-]{36}$/i.test(current)) return current;
    const next = uuid();
    storage.setItem(key, next);
    return next;
  } catch {
    return uuid();
  }
}

function trafficSource(): string {
  const params = new URLSearchParams(window.location.search);
  const tagged = (params.get("utm_source") || params.get("source") || "").toLowerCase();
  const referrer = document.referrer.toLowerCase();
  const candidate = tagged || referrer;
  if (!candidate) return "direct";
  if (/google\./.test(candidate)) return "google";
  if (/whatsapp|wa\.me/.test(candidate)) return "whatsapp";
  if (/instagram/.test(candidate)) return "instagram";
  if (/facebook|fb\.com/.test(candidate)) return "facebook";
  if (/^https?:/.test(candidate)) return new URL(candidate).hostname === window.location.hostname ? "direct" : "referral";
  return ["google", "whatsapp", "instagram", "facebook", "direct", "referral"].includes(candidate) ? candidate : "other";
}

function safePath(path: string): string {
  // Deliberately omit query strings and fragments; never collect submitted data.
  return path.split("?")[0].split("#")[0].slice(0, 240) || "/";
}

export default function VisitorTracker() {
  const location = useLocation();

  useEffect(() => {
    if (!supabase || typeof window === "undefined") return;
    if (navigator.doNotTrack === "1" || (navigator as Navigator & { webdriver?: boolean }).webdriver) return;
    if (BOT_PATTERN.test(navigator.userAgent)) return;

    const path = safePath(location.pathname);
    if (path.startsWith("/admin") || path.startsWith("/customer") || path.startsWith("/track") || path.startsWith("/pay") || path.startsWith("/dashboard") || path.startsWith("/insurance/admin") || path.startsWith("/print/admin")) return;

    let cancelled = false;
    let heartbeat: number | undefined;
    let pagehide: (() => void) | undefined;

    const send = async (eventType: "pageview" | "heartbeat") => {
      if (cancelled) return;
      const visitorId = storedId(localStorage, UUID_KEY);
      const sessionId = storedId(sessionStorage, SESSION_KEY);
      const source = trafficSource();
      const { error } = await supabase!.rpc("track_site_visit", {
        p_visitor_id: visitorId,
        p_session_id: sessionId,
        p_page_path: path,
        p_traffic_source: source,
        p_event_type: eventType,
      });
      if (error && import.meta.env.DEV) console.warn("Visitor analytics was not recorded:", error.message);
    };

    // Recheck owner/staff role before tracking, including when a staff member
    // is viewing a public page while signed in.
    void (async () => {
      const { data } = await supabase!.auth.getUser();
      if (cancelled) return;
      if (data.user) {
        const { data: role } = await supabase!
          .from("user_roles")
          .select("role")
          .eq("user_id", data.user.id)
          .in("role", ["owner", "admin", "agent"])
          .maybeSingle();
        if (cancelled || role) return;
      }
      await send("pageview");
      if (cancelled) return;
      heartbeat = window.setInterval(() => void send("heartbeat"), 15_000);
      pagehide = () => {
        if (heartbeat) window.clearInterval(heartbeat);
        // A final heartbeat is best-effort; active presence naturally expires.
        void send("heartbeat");
      };
      window.addEventListener("pagehide", pagehide);
    })();

    return () => {
      cancelled = true;
      if (heartbeat) window.clearInterval(heartbeat);
      if (pagehide) window.removeEventListener("pagehide", pagehide);
    };
  }, [location.pathname]);

  return null;
}
