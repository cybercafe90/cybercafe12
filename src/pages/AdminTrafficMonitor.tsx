import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Activity, ArrowLeft, Eye, Globe2, RefreshCw, Users, BarChart3 } from "lucide-react";
import { supabase } from "../lib/supabase";

type TrafficOverview = {
  online_now: number;
  visitors_today: number;
  pageviews_today: number;
  visitors_30d: number;
  pageviews_30d: number;
  pageviews_recorded: number;
  top_pages: { path: string; views: number }[];
  sources: { source: string; visits: number }[];
  daily: { day: string; views: number }[];
};

const emptyOverview: TrafficOverview = {
  online_now: 0, visitors_today: 0, pageviews_today: 0, visitors_30d: 0,
  pageviews_30d: 0, pageviews_recorded: 0, top_pages: [], sources: [], daily: [],
};

function Metric({ label, value, detail, icon: Icon }: { label: string; value: string | number; detail: string; icon: typeof Users }) {
  return <article className="traffic-metric"><span className="traffic-metric-icon"><Icon size={19}/></span><span className="traffic-metric-label">{label}</span><strong>{value.toLocaleString("en-IN")}</strong><small>{detail}</small></article>;
}

export default function AdminTrafficMonitor() {
  const [authorized, setAuthorized] = useState(false);
  const [checking, setChecking] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [overview, setOverview] = useState<TrafficOverview>(emptyOverview);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const load = useCallback(async () => {
    if (!supabase) { setError("Supabase is not configured."); return; }
    setLoading(true);
    setError("");
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) throw new Error("Sign in through the owner portal first.");
      const { data: role, error: roleError } = await supabase
        .from("user_roles").select("role")
        .eq("user_id", sessionData.session.user.id).eq("role", "owner").maybeSingle();
      if (roleError) throw roleError;
      if (!role) throw new Error("Owner access required.");
      setAuthorized(true);
      const { data, error: rpcError } = await supabase.rpc("admin_site_traffic_overview");
      if (rpcError) throw rpcError;
      setOverview({ ...emptyOverview, ...(data as Partial<TrafficOverview>) });
      setLastUpdated(new Date());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Visitor analytics could not be loaded.");
    } finally {
      setLoading(false);
      setChecking(false);
    }
  }, []);

  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);
  useEffect(() => {
    if (!authorized) return;
    const timer = window.setInterval(() => void load(), 15_000);
    return () => window.clearInterval(timer);
  }, [authorized, load]);

  const maxViews = Math.max(1, ...overview.daily.map((day) => day.views));
  const totalDays = overview.daily.reduce((sum, day) => sum + day.views, 0);

  return (
    <main className="traffic-page">
      <header className="traffic-header">
        <div>
          <Link to="/admin" className="traffic-back"><ArrowLeft size={15}/> Owner dashboard</Link>
          <p className="traffic-eyebrow">BABA'S CYBER CAFE · ANALYTICS</p>
          <h1>Website visitors</h1>
          <p className="traffic-subtitle">Human-oriented visitor estimates, page views and traffic sources.</p>
        </div>
        <button className="button button-outline" type="button" onClick={() => void load()} disabled={loading || checking}>
          <RefreshCw size={15}/> {loading ? "Refreshing…" : "Refresh"}
        </button>
      </header>

      {error && <div className="notice notice-error" role="alert">{error}</div>}
      {checking ? <div className="traffic-panel">Verifying owner access…</div> : authorized ? <>
        <div className="traffic-updated"><span><i className="traffic-live-dot"/> Updates every 15 seconds</span><span>{lastUpdated ? `Updated ${lastUpdated.toLocaleTimeString("en-IN")}` : "Waiting for data"}</span></div>
        <section className="traffic-metrics" aria-label="Visitor metrics">
          <Metric label="Currently online" value={overview.online_now} detail="Active in the last 30 seconds" icon={Activity}/>
          <Metric label="Unique visitors today" value={overview.visitors_today} detail="Pseudonymous browser IDs" icon={Users}/>
          <Metric label="Page views today" value={overview.pageviews_today} detail="Recorded page loads" icon={Eye}/>
          <Metric label="Unique visitors · 30 days" value={overview.visitors_30d} detail="Rolling 30-day estimate" icon={Globe2}/>
        </section>

        <section className="traffic-grid">
          <article className="traffic-panel traffic-wide">
            <div className="traffic-panel-heading"><div><h2>Daily page views</h2><p>Last 14 days · {totalDays.toLocaleString("en-IN")} recorded views</p></div><BarChart3 size={20}/></div>
            <div className="traffic-chart" role="img" aria-label="Daily page views for the last 14 days">
              {overview.daily.map((day) => <div className="traffic-bar-column" key={day.day} title={`${day.day}: ${day.views} views`}><span className="traffic-bar-value">{day.views || ""}</span><div className="traffic-bar-track"><i style={{ height: `${Math.max(day.views ? 5 : 0, day.views / maxViews * 100)}%` }}/></div><small>{new Date(day.day + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}</small></div>)}
            </div>
          </article>
          <article className="traffic-panel">
            <div className="traffic-panel-heading"><div><h2>Top pages</h2><p>Most viewed in 30 days</p></div></div>
            {overview.top_pages.length ? <ol className="traffic-list">{overview.top_pages.map((page) => <li key={page.path}><span title={page.path}>{page.path}</span><strong>{page.views.toLocaleString("en-IN")}</strong></li>)}</ol> : <p className="traffic-empty">No page views recorded yet.</p>}
          </article>
          <article className="traffic-panel">
            <div className="traffic-panel-heading"><div><h2>Traffic sources</h2><p>Visits in the last 30 days</p></div></div>
            {overview.sources.length ? <ul className="traffic-list">{overview.sources.map((source) => <li key={source.source}><span>{source.source[0].toUpperCase() + source.source.slice(1)}</span><strong>{source.visits.toLocaleString("en-IN")}</strong></li>)}</ul> : <p className="traffic-empty">Traffic sources will appear here.</p>}
          </article>
        </section>
        <p className="traffic-footnote">This is an estimate, not a guarantee that every recorded visit is human. Known crawlers, monitoring agents, staff accounts and visitors with Do Not Track enabled are excluded where detectable. No IP addresses, full referrer URLs, query strings or form contents are stored. Browser storage resets and shared devices can affect unique-visitor estimates.</p>
      </> : <div className="traffic-panel">Open the owner dashboard and sign in with the authorized owner account to view analytics.</div>}
    </main>
  );
}
