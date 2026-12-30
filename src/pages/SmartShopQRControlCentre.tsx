import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  Activity, AlertCircle, ArrowDownToLine, ArrowUpRight, BadgeCheck, Banknote,
  CalendarClock, CheckCircle2, ChevronRight, CirclePause, CirclePlay,
  Clock3, CreditCard, LayoutDashboard, LifeBuoy, LoaderCircle, LogOut, Plus,
  RefreshCw, Search, ShieldCheck, Store, Trash2, Users, Wallet, XCircle,
} from "lucide-react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import "../smart-shop-qr-admin.css";

type Shop = {
  id: string; shop_name: string; slug: string; owner_id: string; owner_name: string;
  phone: string; email: string | null; category: string; logo_path: string | null; plan_code: string;
  plan_expires_at: string | null; service_addon_expires_at: string | null;
  status: "active" | "pending_payment" | "suspended" | "archived"; is_published: boolean; created_at: string;
};
type CashRequest = { id: string; shop_id: string; owner_id: string; plan_code: string; amount_paise: number; status: "pending" | "paid" | "rejected" | "cancelled"; created_at: string; confirmed_at: string | null };
type Payment = {
  id: string; shop_id: string; owner_id: string; purchase_type: string; plan_code: string;
  amount_paise: number; currency: string; provider_order_id: string;
  provider_payment_id: string | null; status: string; created_at: string; paid_at: string | null;
};
type Subscription = {
  id: string; shop_id: string; plan_code: string; amount_paise: number;
  status: string; starts_at: string | null; ends_at: string | null; created_at: string;
};
type Ticket = {
  id: string; shop_id: string; subject: string; description: string;
  status: "open" | "in_progress" | "completed" | "cancelled";
  priority: "normal" | "high" | "urgent"; assigned_to: string | null;
  due_at: string | null; created_at: string; updated_at: string;
};
type Audit = { id: number; shop_id: string | null; actor_id: string | null; action: string; details: Record<string, unknown>; created_at: string };
type Plan = { code: string; name: string; price_paise: number; duration_days: number | null; is_active: boolean; features: Record<string, unknown> };

const money = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format((paise || 0) / 100);
const date = (value?: string | null) => value ? new Date(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";
const dateTime = (value?: string | null) => value ? new Date(value).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
const csvCell = (value: unknown) => '"' + String(value ?? "").replace(/"/g, '""') + '"';

const nav = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "shops", label: "Shops", icon: Store },
  { id: "subscriptions", label: "Subscriptions", icon: CalendarClock },
  { id: "payments", label: "Payments", icon: CreditCard },
  { id: "servicing", label: "Servicing", icon: LifeBuoy },
  { id: "analytics", label: "Analytics", icon: Activity },
  { id: "reports", label: "Reports", icon: ArrowDownToLine },
  { id: "security", label: "Staff & security", icon: ShieldCheck },
] as const;
type Tab = typeof nav[number]["id"];

export default function SmartShopQRControlCentre() {
  const [tab, setTab] = useState<Tab>("overview");
  const [userId, setUserId] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(Boolean(supabase));
  const [now, setNow] = useState(0);
  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [shops, setShops] = useState<Shop[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [cashRequests, setCashRequests] = useState<CashRequest[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [audit, setAudit] = useState<Audit[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [scans, setScans] = useState<{ scanned_at: string; source: string }[]>([]);
  const [query, setQuery] = useState("");
  const [ticketShop, setTicketShop] = useState("");
  const [ticketSubject, setTicketSubject] = useState("");
  const [ticketDescription, setTicketDescription] = useState("");
  const [ticketPriority, setTicketPriority] = useState<Ticket["priority"]>("normal");
  const [ticketBusy, setTicketBusy] = useState(false);
  const [realtimeStatus, setRealtimeStatus] = useState<"connecting" | "live" | "reconnecting">("connecting");

  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (alive) { setUserId(data.user?.id ?? null); setAuthLoading(false); }
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (alive) setUserId(session?.user.id ?? null);
    });
    return () => { alive = false; listener.subscription.unsubscribe(); };
  }, []);

  const load = useCallback(async () => {
    if (!supabase || !userId) return;
    setLoading(true); setError(""); setNotice("");
    const role = await supabase.from("user_roles").select("role").eq("user_id", userId).eq("role", "owner").maybeSingle();
    if (role.error || !role.data) {
      setAuthorized(false); setLoading(false);
      setError("Owner access is required. This account is not authorised for Smart Shop QR administration.");
      return;
    }
    setAuthorized(true);
    const results = await Promise.all([
      supabase.from("shop_profiles").select("id,shop_name,slug,owner_id,owner_name,phone,email,category,logo_path,plan_code,plan_expires_at,service_addon_expires_at,status,is_published,created_at").order("created_at", { ascending: false }).limit(1000),
      supabase.from("shop_payment_orders").select("id,shop_id,owner_id,purchase_type,plan_code,amount_paise,currency,provider_order_id,provider_payment_id,status,created_at,paid_at").order("created_at", { ascending: false }).limit(500),
      supabase.from("shop_cash_payment_requests").select("id,shop_id,owner_id,plan_code,amount_paise,status,created_at,confirmed_at").order("created_at", { ascending: false }).limit(500),
      supabase.from("shop_subscriptions").select("id,shop_id,plan_code,amount_paise,status,starts_at,ends_at,created_at").order("created_at", { ascending: false }).limit(500),
      supabase.from("shop_service_requests").select("*").order("created_at", { ascending: false }).limit(500),
      supabase.from("shop_audit_logs").select("id,shop_id,actor_id,action,details,created_at").order("created_at", { ascending: false }).limit(100),
      supabase.from("shop_plans").select("code,name,price_paise,duration_days,is_active,features").order("price_paise"),
      supabase.from("shop_scan_events").select("scanned_at,source").gte("scanned_at", new Date(Date.now() - 30 * 86400000).toISOString()).limit(10000),
    ]);
    const labels = ["shops", "payments", "cash requests", "subscriptions", "servicing requests", "audit log", "plans", "scan analytics"];
    const failed = results.map((r, i) => r.error ? labels[i] + ": " + r.error.message : "").filter(Boolean);
    if (results[0].data) setShops(results[0].data as Shop[]);
    if (results[1].data) setPayments(results[1].data as Payment[]);
    if (results[2].data) setCashRequests(results[2].data as CashRequest[]);
    if (results[3].data) setSubscriptions(results[3].data as Subscription[]);
    if (results[4].data) setTickets(results[4].data as Ticket[]);
    if (results[5].data) setAudit(results[5].data as Audit[]);
    if (results[6].data) {
      const loadedPlans = results[6].data as Plan[];
      setPlans(loadedPlans);
      setPriceDrafts(Object.fromEntries(loadedPlans.map(plan => [plan.code, (plan.price_paise / 100).toFixed(2)])));
    }
    if (results[7].data) setScans(results[7].data as { scanned_at: string; source: string }[]);
    if (failed.length) setError("Some modules could not load. " + failed.join(" · "));
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    void Promise.resolve().then(() => load());
  }, [userId, load]);

  // Owner-only live refresh for shop profile changes.
  useEffect(() => {
    if (!supabase || !userId || !authorized) return;
    const client = supabase;
    let refreshTimer: number | undefined;
    let disposed = false;
    const channel = client
      .channel("smart-shop-admin-shop-profiles")
      .on("postgres_changes", { event: "*", schema: "public", table: "shop_profiles" }, () => {
        if (refreshTimer !== undefined) window.clearTimeout(refreshTimer);
        refreshTimer = window.setTimeout(() => {
          if (!disposed) void load();
        }, 300);
      })
      .subscribe((status) => {
        if (disposed) return;
        if (status === "SUBSCRIBED") setRealtimeStatus("live");
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") setRealtimeStatus("reconnecting");
      });

    return () => {
      disposed = true;
      if (refreshTimer !== undefined) window.clearTimeout(refreshTimer);
      void client.removeChannel(channel);
    };
  }, [userId, authorized, load]);

  useEffect(() => {
    const first = window.setTimeout(() => setNow(Date.now()), 0);
    const interval = window.setInterval(() => setNow(Date.now()), 60000);
    return () => { window.clearTimeout(first); window.clearInterval(interval); };
  }, []);

  const shopById = useMemo(() => new Map(shops.map(shop => [shop.id, shop])), [shops]);
  const paidPayments = payments.filter(p => p.status === "paid");
  const revenue = paidPayments.reduce((sum, p) => sum + p.amount_paise, 0);
  const activeSubs = subscriptions.filter(s => s.status === "active" && (!s.ends_at || new Date(s.ends_at).getTime() >= now));
  const expiringShops = shops.filter(s => s.plan_code !== "free" && s.plan_expires_at && new Date(s.plan_expires_at).getTime() >= now && new Date(s.plan_expires_at).getTime() < now + 30 * 86400000);
  const filteredShops = shops.filter(s => [s.shop_name,s.owner_name,s.phone,s.slug,s.category,s.plan_code].join(" ").toLowerCase().includes(query.toLowerCase()));
  const filteredPayments = payments.filter(p => [p.provider_order_id,p.provider_payment_id,p.status,p.plan_code,shopById.get(p.shop_id)?.shop_name].join(" ").toLowerCase().includes(query.toLowerCase()));

  async function confirmCashPayment(request: CashRequest) {
    if (!supabase || !authorized || request.status !== "pending") return;
    const shopName = shopById.get(request.shop_id)?.shop_name ?? "this shop";
    if (!window.confirm(`Confirm that cash of ${money(request.amount_paise)} has actually been received from ${shopName}? This will activate and publish the shop.`)) return;
    setLoading(true); setError(""); setNotice("");
    const { data, error: confirmError } = await supabase.rpc("admin_confirm_shop_cash_payment", { p_request_id: request.id });
    if (confirmError || data?.activated !== true) { setError(confirmError?.message ?? "Cash confirmation could not be completed."); setLoading(false); return; }
    setNotice("Cash receipt confirmed and shop activated · " + shopName);
    await load();
  }
  async function rejectCashPayment(request: CashRequest) {
    if (!supabase || !authorized || request.status !== "pending") return;
    const shopName = shopById.get(request.shop_id)?.shop_name ?? "this shop";
    if (!window.confirm(`Reject this cash request for ${shopName}? The shop will remain inactive and can choose online payment later.`)) return;
    setLoading(true); setError(""); setNotice("");
    const { data, error: rejectError } = await supabase.rpc("admin_reject_shop_cash_payment", { p_request_id: request.id });
    if (rejectError || data?.rejected !== true) { setError(rejectError?.message ?? "Cash request could not be rejected."); setLoading(false); return; }
    setNotice("Cash request rejected · " + shopName + ". The shop remains inactive.");
    await load();
  }
  async function moderate(shop: Shop, patch: Partial<Shop>, action: string) {
    if (!supabase || !authorized) return;
    setLoading(true); setError(""); setNotice("");
    const { data, error: updateError } = await supabase.from("shop_profiles").update(patch).eq("id", shop.id).select("id,shop_name,slug,owner_id,owner_name,phone,email,category,logo_path,plan_code,plan_expires_at,service_addon_expires_at,status,is_published,created_at").single();
    if (updateError) { setError(updateError.message); setLoading(false); return; }
    setShops(old => old.map(s => s.id === shop.id ? data as Shop : s));
    setNotice(action + " · " + shop.shop_name);
    await load();
  }

  async function permanentlyDeleteShop(shop: Shop) {
    if (!supabase || !authorized) return;
    const confirmation = window.prompt(
      'PERMANENT DELETION: This removes "' + shop.shop_name + '" and its QR profile, logo, subscriptions, payment records, service requests, scan analytics, revisions and shop audit history. This cannot be undone. Type the exact shop name to confirm:',
    );
    if (confirmation !== shop.shop_name) {
      if (confirmation !== null) setError("Shop name did not match. Nothing was deleted.");
      return;
    }
    const finalConfirmation = window.confirm('Permanently delete "' + shop.shop_name + '"? This action cannot be reversed.');
    if (!finalConfirmation) return;

    setLoading(true); setError(""); setNotice("");
    const { data, error: deleteError } = await supabase.rpc("admin_delete_shop_permanently", {
      p_shop_id: shop.id,
      p_confirm_shop_name: confirmation,
    });
    if (deleteError) {
      setError("Could not permanently delete shop: " + deleteError.message);
      setLoading(false);
      return;
    }

    setShops(old => old.filter(item => item.id !== shop.id));
    setPayments(old => old.filter(item => item.shop_id !== shop.id));
    setSubscriptions(old => old.filter(item => item.shop_id !== shop.id));
    setTickets(old => old.filter(item => item.shop_id !== shop.id));
    setAudit(old => old.filter(item => item.shop_id !== shop.id));
    const logoPath = shop.logo_path || (data && typeof data === "object" && "logo_path" in data ? String((data as {logo_path?: unknown}).logo_path || "") : "");
    if (logoPath) {
      const { error: storageError } = await supabase.storage.from("shop-logos").remove([logoPath]);
      if (storageError) {
        setNotice(shop.shop_name + " was permanently deleted from the database. Logo file cleanup needs administrator attention: " + storageError.message);
        setLoading(false);
        return;
      }
    }
    await load();
    setNotice(shop.shop_name + " and its associated Smart Shop QR records were permanently deleted.");
  }

  async function createTicket(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !ticketShop || ticketSubject.trim().length < 3) return;
    setTicketBusy(true); setError(""); setNotice("");
    const { error: insertError } = await supabase.from("shop_service_requests").insert({
      shop_id: ticketShop, subject: ticketSubject.trim(), description: ticketDescription.trim(),
      priority: ticketPriority, status: "open", created_by: userId,
    });
    setTicketBusy(false);
    if (insertError) { setError(insertError.message); return; }
    setTicketSubject(""); setTicketDescription(""); setTicketShop(""); setTicketPriority("normal");
    setNotice("Servicing request created.");
    await load();
  }

  async function updateTicket(ticket: Ticket, status: Ticket["status"]) {
    if (!supabase || !authorized) return;
    setLoading(true);
    const { error: updateError } = await supabase.from("shop_service_requests").update({ status, updated_at: new Date().toISOString() }).eq("id", ticket.id);
    if (updateError) setError(updateError.message);
    else setNotice("Request status updated.");
    await load();
  }

  async function togglePlanFeature(plan: Plan, feature: string) {
    if (!supabase || !authorized || !["basic","starter","pro","business"].includes(plan.code)) return;
    const next = feature === "qr_styles" ? (Number(plan.features?.qr_styles) === 2 ? 1 : 2) : plan.features?.[feature] !== true;
    setLoading(true); setError(""); setNotice("");
    const { error: updateError } = await supabase.rpc("admin_update_shop_plan_features", {
      p_plan_code: plan.code, p_features: { [feature]: next },
    });
    if (updateError) setError("Could not update plan feature: " + updateError.message);
    else { setPlans(old => old.map(item => item.code === plan.code ? { ...item, features: { ...item.features, [feature]: next } } : item)); setNotice(plan.name + " · " + feature.replace(/_/g," ") + (next ? " enabled" : " disabled")); }
    setLoading(false);
  }

  async function savePlanPrice(plan: Plan) {
    if (!supabase || !authorized || !["basic", "starter", "pro", "business", "service_monthly"].includes(plan.code)) return;
    const raw = (priceDrafts[plan.code] ?? (plan.price_paise / 100).toFixed(2)).trim();
    if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(raw)) { setError("Enter a valid amount with up to two decimal places."); return; }
    const [whole, fraction = ""] = raw.split(".");
    const pricePaise = Number(whole) * 100 + Number((fraction + "00").slice(0, 2));
    if (!Number.isSafeInteger(pricePaise) || pricePaise < 100 || pricePaise > 100000000) { setError("Plan price must be between ₹1 and ₹10,00,000."); return; }
    if (pricePaise === plan.price_paise) { setNotice("No price change to save."); return; }
    setLoading(true); setError(""); setNotice("");
    const { data, error: updateError } = await supabase.rpc("admin_update_shop_plan_price", { p_plan_code: plan.code, p_price_paise: pricePaise });
    if (updateError) { setError("Could not update " + plan.name + " price: " + updateError.message); setLoading(false); return; }
    const savedPrice = typeof data === "number" ? data : pricePaise;
    setPlans(old => old.map(item => item.code === plan.code ? { ...item, price_paise: savedPrice } : item));
    setPriceDrafts(old => ({ ...old, [plan.code]: (savedPrice / 100).toFixed(2) }));
    setNotice(plan.name + " price updated to " + money(savedPrice) + ". New checkouts use this amount; existing orders and subscriptions retain their recorded amounts.");
    setLoading(false); await load();
  }
  function exportCsv(kind: "shops" | "payments" | "subscriptions" | "servicing") {
    const rows = kind === "shops" ? shops : kind === "payments" ? payments : kind === "subscriptions" ? subscriptions : tickets;
    if (!rows.length) { setNotice("There is no data to export yet."); return; }
    const headers = Object.keys(rows[0] as Record<string, unknown>);
    const csv = [headers.map(csvCell).join(","), ...rows.map(row => headers.map(h => csvCell((row as unknown as Record<string, unknown>)[h])).join(","))].join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "smart-shop-" + kind + "-" + new Date().toISOString().slice(0,10) + ".csv";
    document.body.appendChild(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url);
  }

  const chart = Array.from({ length: 14 }, (_, index) => {
    const day = new Date(now); day.setHours(0,0,0,0); day.setDate(day.getDate() - (13 - index));
    const next = new Date(day); next.setDate(next.getDate() + 1);
    return { label: day.toLocaleDateString("en-IN", { day: "2-digit", month: "short" }), count: scans.filter(s => new Date(s.scanned_at) >= day && new Date(s.scanned_at) < next).length };
  });
  const maxScan = Math.max(1, ...chart.map(d => d.count));

  if (authLoading) return <div className="sscc-loading"><LoaderCircle className="sscc-spin"/> Checking secure administrator session…</div>;
  if (!supabase) return <div className="sscc-loading"><AlertCircle/> Secure account service is not configured.</div>;
  if (!userId) return <div className="sscc-login"><ShieldCheck size={34}/><h1>Smart Shop QR Admin</h1><p>Sign in using the BABA'S CYBER CAFE owner account.</p><Link to="/admin/login" className="sscc-primary">Open owner sign-in</Link><Link to="/" className="sscc-back">Back to main portal</Link></div>;

  return <main className="sscc-root">
    <aside className="sscc-sidebar">
      <Link to="/" className="sscc-brand"><span className="sscc-mark"><Store size={21}/></span><span><b>BABA'S</b><small>SMART SHOP QR</small></span></Link>
      <div className="sscc-side-label">CONTROL CENTRE</div>
      <nav aria-label="Admin modules">{nav.map(item => { const Icon = item.icon; return <button key={item.id} className={tab === item.id ? "sscc-nav active" : "sscc-nav"} onClick={() => {setTab(item.id);setQuery("");}}><Icon size={17}/><span>{item.label}</span>{item.id === "servicing" && tickets.filter(t=>t.status==="open").length > 0 && <i>{tickets.filter(t=>t.status==="open").length}</i>}</button>; })}</nav>
      <div className="sscc-sidebar-bottom"><span><span className="sscc-online-dot"/> Owner access verified</span><button onClick={() => void supabase?.auth.signOut()}><LogOut size={16}/> Sign out</button></div>
    </aside>
    <section className="sscc-main">
      <header className="sscc-topbar"><div><span className="sscc-eyebrow">BABA'S CYBER CAFE · ADMINISTRATION</span><h1>{nav.find(n=>n.id===tab)?.label}</h1></div><div className="sscc-top-actions"><span className={"sscc-live-indicator " + (realtimeStatus === "live" ? "is-live" : "is-reconnecting")}><i/> {realtimeStatus === "live" ? "Live updates" : "Reconnecting"}</span><span className="sscc-owner-chip"><ShieldCheck size={15}/> Owner</span><button className="sscc-icon-btn" onClick={()=>void load()} disabled={loading} aria-label="Refresh data"><RefreshCw size={17} className={loading ? "sscc-spin" : ""}/></button></div></header>
      {error && <div className="sscc-alert error" role="alert"><AlertCircle size={17}/>{error}</div>}
      {notice && <div className="sscc-alert success" role="status"><CheckCircle2 size={17}/>{notice}</div>}
      {loading && <div className="sscc-loading-inline"><LoaderCircle className="sscc-spin" size={16}/> Updating live records…</div>}
      {tab === "overview" && <>
        <div className="sscc-welcome"><div><span>OPERATIONS SNAPSHOT</span><h2>Shop network at a glance</h2><p>Live records from the Smart Shop QR database.</p></div><div className="sscc-welcome-icon"><Activity size={27}/></div></div>
        <div className="sscc-metrics">
          <Metric icon={<Store/>} label="Registered shops" value={shops.length.toLocaleString("en-IN")} detail={shops.filter(s=>s.status==="active").length+" active"} />
          <Metric icon={<Wallet/>} label="Verified revenue" value={money(revenue)} detail={paidPayments.length+" captured payments"} />
          <Metric icon={<BadgeCheck/>} label="Active subscriptions" value={activeSubs.length.toLocaleString("en-IN")} detail={expiringShops.length+" expiring within 30 days"} />
          <Metric icon={<Activity/>} label="QR scans · 30 days" value={scans.length.toLocaleString("en-IN")} detail="Privacy-minimised event count" />
        </div>
        <div className="sscc-grid-two"><section className="sscc-panel"><PanelTitle title="Recent payments" action="View all" onAction={()=>setTab("payments")}/><DataTable headers={["Shop","Plan","Amount","Status"]} empty="No payment records yet.">{payments.slice(0,6).map(p=><tr key={p.id}><td><b>{shopById.get(p.shop_id)?.shop_name ?? "Shop record unavailable"}</b><small>{dateTime(p.created_at)}</small></td><td>{p.plan_code}</td><td>{money(p.amount_paise)}</td><td><Status value={p.status}/></td></tr>)}</DataTable></section>
        <section className="sscc-panel"><PanelTitle title="Subscription watchlist" action="View all" onAction={()=>setTab("subscriptions")}/>{expiringShops.length ? expiringShops.slice(0,6).map(s=><div className="sscc-list-row" key={s.id}><div><b>{s.shop_name}</b><small>{s.plan_code} · expires {date(s.plan_expires_at)}</small></div><span className="sscc-pill warning">Expiring</span></div>) : <Empty text="No paid plans expiring in the next 30 days."/>}</section></div>
      </>}
      {tab === "shops" && <><div className="sscc-section-intro"><div><h2>Shop directory</h2><p>Manage shop access and permanently remove unwanted shop accounts and associated records.</p></div><button className="sscc-secondary" onClick={()=>exportCsv("shops")}><ArrowDownToLine size={15}/> Export CSV</button></div><Toolbar query={query} setQuery={setQuery} placeholder="Search shop, owner, phone, category or slug"/><div className="sscc-panel"><DataTable headers={["Shop / owner","Plan","Expiry","Status","Visibility","Actions"]} empty="No shops registered yet.">{filteredShops.map(shop=><tr key={shop.id}><td><b>{shop.shop_name}</b><small>{shop.owner_name} · {shop.phone}</small><small>{shop.slug}</small></td><td>{shop.plan_code}</td><td>{date(shop.plan_expires_at)}</td><td><Status value={shop.status}/></td><td><Status value={shop.is_published ? "published" : "hidden"}/></td><td><div className="sscc-row-actions"><button disabled={loading} onClick={()=>void moderate(shop,{status:shop.status==="suspended"?"active":"suspended"},shop.status==="suspended"?"Shop reactivated":"Shop suspended")}>{shop.status==="suspended"?<CirclePlay size={15}/>:<CirclePause size={15}/>} {shop.status==="suspended"?"Reactivate":"Suspend"}</button><button disabled={loading} onClick={()=>void moderate(shop,{is_published:!shop.is_published},shop.is_published?"Shop hidden":"Shop published")}>{shop.is_published?"Hide":"Publish"}</button><a href={"/shop/"+encodeURIComponent(shop.slug)} target="_blank" rel="noreferrer">View <ArrowUpRight size={13}/></a><button className="sscc-delete-shop" disabled={loading} onClick={()=>void permanentlyDeleteShop(shop)} title="Permanently delete shop and all associated records"><Trash2 size={15}/> Permanently delete</button></div></td></tr>)}</DataTable></div></>}
      {tab === "subscriptions" && <><div className="sscc-section-intro"><div><h2>Plans & subscriptions</h2><p>Change live prices for new checkouts. Historical orders and paid subscriptions keep their original amounts.</p></div><button className="sscc-secondary" onClick={()=>exportCsv("subscriptions")}><ArrowDownToLine size={15}/> Export CSV</button></div><div className="sscc-plan-grid">{plans.map(p=><article className="sscc-plan" key={p.code}><span>{p.name}</span><b>{money(p.price_paise)}</b><small>{p.duration_days ? p.duration_days+" days" : "No expiry"} · {p.is_active?"Available":"Disabled"}</small>{["basic","starter","pro","business","service_monthly"].includes(p.code) && <div className="sscc-price-editor"><label htmlFor={"plan-price-"+p.code}>New price (₹)</label><input id={"plan-price-"+p.code} type="number" inputMode="decimal" min="1" max="1000000" step="0.01" value={priceDrafts[p.code] ?? (p.price_paise/100).toFixed(2)} onChange={e=>setPriceDrafts(old=>({...old,[p.code]:e.target.value}))} aria-label={p.name+" new price in rupees"}/><button type="button" className="sscc-primary" disabled={loading || !priceDrafts[p.code] || Number(priceDrafts[p.code]) === p.price_paise/100} onClick={()=>void savePlanPrice(p)}>Save price</button></div>}{["qr_styles","svg_downloads","print_exports","analytics","priority_support","assisted_setup"].map(feature=><button type="button" key={feature} className="sscc-secondary" disabled={loading || !["basic","starter","pro","business"].includes(p.code)} onClick={()=>void togglePlanFeature(p,feature)}>{(feature === "qr_styles" ? Number(p.features?.qr_styles) === 2 : p.features?.[feature] === true) ? "✓ " : "— "}{feature === "qr_styles" ? "premium QR style" : feature.replace(/_/g," ")}</button>)}</article>)}</div><div className="sscc-panel"><DataTable headers={["Shop","Plan","Amount","Period","Status"]} empty="No subscription history yet.">{subscriptions.map(s=><tr key={s.id}><td><b>{shopById.get(s.shop_id)?.shop_name ?? "Shop record unavailable"}</b></td><td>{s.plan_code}</td><td>{money(s.amount_paise)}</td><td>{date(s.starts_at)} – {date(s.ends_at)}</td><td><Status value={s.status}/></td></tr>)}</DataTable></div></>}
      {tab === "payments" && <><div className="sscc-section-intro"><div><h2>Payment reconciliation</h2><p>Razorpay order references and captured status from verified webhook records.</p></div><button className="sscc-secondary" onClick={()=>exportCsv("payments")}><ArrowDownToLine size={15}/> Export CSV</button></div><Toolbar query={query} setQuery={setQuery} placeholder="Search order ID, payment ID, shop or status"/><section className="sscc-panel"><h3>Cash subscription requests</h3><p>Only confirm after physically receiving the full amount. Confirmation activates the new shop; pending requests remain private.</p><DataTable headers={["Shop / owner","Plan","Amount","Requested","Status","Action"]} empty="No cash payment requests yet.">{cashRequests.map(r=><tr key={r.id}><td><b>{shopById.get(r.shop_id)?.shop_name ?? "Shop record unavailable"}</b><small>{shopById.get(r.shop_id)?.owner_name ?? r.owner_id}</small></td><td>{r.plan_code}</td><td>{money(r.amount_paise)}</td><td>{dateTime(r.created_at)}</td><td><Status value={r.status}/></td><td>{r.status === "pending" ? <div className="sscc-row-actions"><button className="sscc-primary" disabled={loading} onClick={()=>void confirmCashPayment(r)}><CheckCircle2 size={14}/> Confirm cash received</button><button disabled={loading} onClick={()=>void rejectCashPayment(r)}>Reject</button></div> : r.confirmed_at ? dateTime(r.confirmed_at) : "—"}</td></tr>)}</DataTable></section><div className="sscc-metrics compact"><Metric icon={<Banknote/>} label="Captured amount" value={money(revenue)} detail="Captured orders only"/><Metric icon={<CheckCircle2/>} label="Captured" value={paidPayments.length} detail="Webhook-confirmed"/><Metric icon={<Clock3/>} label="Pending" value={payments.filter(p=>p.status==="pending").length} detail="Awaiting provider result"/><Metric icon={<XCircle/>} label="Failed / refunded" value={payments.filter(p=>["failed","refunded"].includes(p.status)).length} detail="Review provider dashboard"/></div><div className="sscc-panel"><DataTable headers={["Shop / order","Payment ID","Type / plan","Amount","Status","Paid at"]} empty="No payment orders found.">{filteredPayments.map(p=><tr key={p.id}><td><b>{shopById.get(p.shop_id)?.shop_name ?? "Shop record unavailable"}</b><small>{p.provider_order_id}</small></td><td className="sscc-mono">{p.provider_payment_id ?? "Not captured"}</td><td>{p.purchase_type}<small>{p.plan_code}</small></td><td>{money(p.amount_paise)}</td><td><Status value={p.status}/></td><td>{dateTime(p.paid_at)}</td></tr>)}</DataTable></div><p className="sscc-security-note"><ShieldCheck size={16}/> Payment status is never manually changed here. Reconcile refunds and disputes in Razorpay, then use the verified webhook workflow.</p></>}
      {tab === "servicing" && <><div className="sscc-section-intro"><div><h2>Servicing desk</h2><p>Track optional ₹99 / 30-day servicing and operational support requests.</p></div><button className="sscc-secondary" onClick={()=>exportCsv("servicing")}><ArrowDownToLine size={15}/> Export CSV</button></div><form className="sscc-ticket-form" onSubmit={createTicket}><h3><Plus size={17}/> Create service request</h3><label>Shop<select required value={ticketShop} onChange={e=>setTicketShop(e.target.value)}><option value="">Select a shop</option>{shops.map(s=><option key={s.id} value={s.id}>{s.shop_name} · {s.owner_name}</option>)}</select></label><label>Request title<input required minLength={3} maxLength={120} value={ticketSubject} onChange={e=>setTicketSubject(e.target.value)} placeholder="e.g. Update shop contact details"/></label><label>Description<textarea rows={2} maxLength={1000} value={ticketDescription} onChange={e=>setTicketDescription(e.target.value)} placeholder="Describe the requested work"/></label><label>Priority<select value={ticketPriority} onChange={e=>setTicketPriority(e.target.value as Ticket["priority"])}><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></select></label><button className="sscc-primary" disabled={ticketBusy || !ticketShop || ticketSubject.trim().length<3}>{ticketBusy?<LoaderCircle className="sscc-spin" size={16}/>:<Plus size={16}/>} Create request</button></form><div className="sscc-panel"><DataTable headers={["Request","Shop","Priority","Created","Status","Update"]} empty="No servicing requests. Create one above to begin tracking work.">{tickets.map(t=><tr key={t.id}><td><b>{t.subject}</b><small>{t.description}</small></td><td>{shopById.get(t.shop_id)?.shop_name ?? "Shop record unavailable"}</td><td><Status value={t.priority}/></td><td>{dateTime(t.created_at)}</td><td><Status value={t.status}/></td><td><select aria-label={"Update "+t.subject} value={t.status} onChange={e=>void updateTicket(t,e.target.value as Ticket["status"])}><option value="open">Open</option><option value="in_progress">In progress</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></td></tr>)}</DataTable></div></>}
      {tab === "analytics" && <><div className="sscc-section-intro"><div><h2>QR performance</h2><p>Daily scan-event counts. No raw IP addresses or visitor identities are shown.</p></div></div><div className="sscc-metrics compact"><Metric icon={<Activity/>} label="Scans · 30 days" value={scans.length.toLocaleString("en-IN")} detail="Available scan records"/><Metric icon={<Store/>} label="Published shops" value={shops.filter(s=>s.is_published && s.status==="active").length} detail="Publicly visible profiles"/><Metric icon={<Users/>} label="Registered owners" value={new Set(shops.map(s=>s.owner_id)).size} detail="One shop per account"/></div><section className="sscc-panel sscc-chart-panel"><h3>Daily scans · last 14 days</h3><div className="sscc-bars">{chart.map(d=><div className="sscc-bar-col" key={d.label}><b>{d.count || ""}</b><div className="sscc-bar-track"><i style={{height:Math.max(3,d.count/maxScan*100)+"%"}}/></div><small>{d.label}</small></div>)}</div></section><section className="sscc-panel"><h3>Shop leaderboard</h3><DataTable headers={["Shop","Category","Plan","Status"]} empty="No shops available.">{[...shops].sort((a,b)=>b.id.localeCompare(a.id)).slice(0,10).map(s=><tr key={s.id}><td><b>{s.shop_name}</b></td><td>{s.category}</td><td>{s.plan_code}</td><td><Status value={s.status}/></td></tr>)}</DataTable></section></>}
      {tab === "reports" && <><div className="sscc-section-intro"><div><h2>Reports & exports</h2><p>Download operational records for offline accounting and review.</p></div></div><div className="sscc-report-grid">{(["shops","payments","subscriptions","servicing"] as const).map(k=><button className="sscc-report-card" key={k} onClick={()=>exportCsv(k)}><ArrowDownToLine size={20}/><b>{k[0].toUpperCase()+k.slice(1)} report</b><small>{k==="shops"?shops.length:k==="payments"?payments.length:k==="subscriptions"?subscriptions.length:tickets.length} records · CSV</small></button>)}</div><div className="sscc-security-note"><ShieldCheck size={16}/> Exports are available only after the owner role is verified. Treat downloaded payment and contact data as confidential.</div></>}
      {tab === "security" && <><div className="sscc-section-intro"><div><h2>Staff & security</h2><p>Current session and security controls for this control centre.</p></div></div><div className="sscc-security-card"><div className="sscc-security-icon"><ShieldCheck size={24}/></div><div><b>Owner access verified</b><p>Current account passed the database-backed user_roles check.</p><small>Session user ID: {userId}</small></div><Status value="verified"/></div><div className="sscc-security-grid"><article><h3>Access policy</h3><p>All administrative reads and writes are additionally protected by database Row-Level Security and the private.is_owner() policy. UI checks are not treated as the security boundary.</p></article><article><h3>Payment integrity</h3><p>Captured status comes from the verified Razorpay webhook. This dashboard cannot mark orders paid or alter provider payment identifiers.</p></article><article><h3>Audit trail</h3><p>Latest {audit.length} owner audit events visible under the existing audit-log policy.</p></article><article><h3>Staff accounts</h3><p>Staff invitation and role editing are intentionally not enabled. Add staff only after a server-side RBAC policy and approval workflow are implemented.</p></article></div><div className="sscc-panel"><h3>Recent audit activity</h3><DataTable headers={["Action","Shop","Actor","Time"]} empty="No audit events recorded yet.">{audit.map(a=><tr key={a.id}><td><b>{a.action}</b><small>{JSON.stringify(a.details)}</small></td><td>{a.shop_id ? shopById.get(a.shop_id)?.shop_name ?? a.shop_id : "System"}</td><td className="sscc-mono">{a.actor_id ?? "System"}</td><td>{dateTime(a.created_at)}</td></tr>)}</DataTable></div></>}
      <footer className="sscc-footer">BABA'S SMART SHOP QR · YOUR TRUST, OUR SERVICE. <span>Production data · Owner restricted</span></footer>
    </section>
  </main>;
}

function Metric({icon,label,value,detail}:{icon:ReactNode;label:string;value:ReactNode;detail:string}) {
  return <article className="sscc-metric"><span className="sscc-metric-icon">{icon}</span><small>{label}</small><b>{value}</b><p>{detail}</p></article>;
}
function PanelTitle({title,action,onAction}:{title:string;action:string;onAction:()=>void}) {
  return <div className="sscc-panel-title"><h3>{title}</h3><button onClick={onAction}>{action}<ChevronRight size={15}/></button></div>;
}
function Empty({text}:{text:string}) { return <div className="sscc-empty">{text}</div>; }
function DataTable({headers,children,empty}:{headers:string[];children:ReactNode;empty:string}) {
  const hasRows = Array.isArray(children) ? children.length > 0 : Boolean(children);
  return <div className="sscc-table-wrap"><table><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{hasRows ? children : <tr><td colSpan={headers.length}><Empty text={empty}/></td></tr>}</tbody></table></div>;
}
function Status({value}:{value:string}) {
  const tone = ["active","paid","completed","published","verified"].includes(value) ? "good" : ["suspended","failed","refunded","cancelled","urgent","hidden","expired"].includes(value) ? "bad" : ["pending","open","in_progress","high","warning"].includes(value) ? "warn" : "neutral";
  const label = value.replace(/_/g," ");
  return <span className={"sscc-status "+tone}>{label}</span>;
}
function Toolbar({query,setQuery,placeholder}:{query:string;setQuery:(value:string)=>void;placeholder:string}) {
  return <div className="sscc-toolbar"><Search size={17}/><input aria-label="Search records" value={query} onChange={e=>setQuery(e.target.value)} placeholder={placeholder}/>{query && <button onClick={()=>setQuery("")} aria-label="Clear search"><XCircle size={16}/></button>}</div>;
}
