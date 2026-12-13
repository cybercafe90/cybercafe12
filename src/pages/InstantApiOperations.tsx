import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, AlertTriangle, ClipboardList, FileClock, RefreshCw, RotateCcw, Wallet, Search, X, Download, ShieldCheck } from "lucide-react";
import { supabase } from "../lib/supabase";

type Order = {
  id: string;
  service_slug: string;
  customer_price: number;
  status: string;
  provider_cost_at_order: number | null;
  provider_cost_actual: number | null;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  paid_at: string | null;
  provider_error_code: string | null;
  razorpay_refund_id?: string | null;
  refund_status?: string | null;
  refund_idempotency_key?: string | null;
  created_at: string;
  fulfilled_at: string | null;
};
type Service = {
  slug: string;
  name: string;
  is_enabled: boolean;
  authorization_verified: boolean;
  endpoint_url: string | null;
  provider_name: string | null;
};
type GatewayDiagnostics = {
  backendConfigured: boolean;
  razorpayConfigured: boolean;
  dataEncryptionConfigured: boolean;
  rateLimitConfigured: boolean;
};
type ServiceDiagnostic = {
  slug: string;
  name: string;
  providerName: string | null;
  enabled: boolean;
  authorizationVerified: boolean;
  endpointApproved: boolean;
  secretConfigured: boolean;
  customerPrice: number;
  providerCost: number | null;
  marginBeforePaymentFees: number | null;
  pricingViable: boolean;
  canEnable: boolean;
  ready: boolean;
  blockers: string[];
};
type Audit = {
  id: string;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
};

const inr = (value: number | null | undefined) => value == null ? "—" : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(value));
const stamp = (value: string | null) => value ? new Date(value).toLocaleString("en-IN") : "—";
const shortId = (value: string) => value.slice(0, 8).toUpperCase();
const capturedStatuses = new Set(["paid", "processing", "succeeded", "failed", "fulfillment_unknown", "refund_pending", "refunded"]);

export default function InstantApiOperations() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [diagnostics, setDiagnostics] = useState<ServiceDiagnostic[]>([]);
  const [gatewayDiagnostics, setGatewayDiagnostics] = useState<GatewayDiagnostics | null>(null);
  const [diagnosticsCheckedAt, setDiagnosticsCheckedAt] = useState<string | null>(null);
  const [audit, setAudit] = useState<Audit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [auditQuery, setAuditQuery] = useState("");
  const [refundBusyId, setRefundBusyId] = useState<string | null>(null);
  const [refundNotice, setRefundNotice] = useState("");
  const [refundError, setRefundError] = useState("");
  const [serviceBusySlug, setServiceBusySlug] = useState<string | null>(null);
  const [serviceNotice, setServiceNotice] = useState("");
  const [serviceError, setServiceError] = useState("");

  const refresh = useCallback(async () => {
    if (!supabase) { setError("Supabase is not configured."); setLoading(false); return; }
    setLoading(true);
    setError("");
    try {
      const [orderResult, serviceResult, auditResult, diagnosticsResult] = await Promise.all([
        supabase.from("instant_api_orders")
          .select("id,service_slug,customer_price,status,provider_cost_at_order,provider_cost_actual,razorpay_order_id,razorpay_payment_id,razorpay_refund_id,refund_status,refund_idempotency_key,paid_at,provider_error_code,created_at,fulfilled_at")
          .order("created_at", { ascending: false }).limit(500),
        supabase.from("instant_api_services")
          .select("slug,name,is_enabled,authorization_verified,endpoint_url,provider_name")
          .eq("is_archived", false)
          .order("sort_order"),
        supabase.from("admin_audit_logs")
          .select("id,actor_id,action,entity_type,entity_id,metadata,created_at")
          .or("entity_type.eq.instant_api_orders,entity_type.eq.instant_api_services,entity_type.eq.instant_api_order,entity_type.eq.instant_api_service,entity_type.eq.instant_api")
          .order("created_at", { ascending: false }).limit(200),
        supabase.functions.invoke("instant-api-gateway", { body: { action: "admin_diagnostics" } }),
      ]);
      const failures: string[] = [];
      if (orderResult.error) {
        failures.push("Orders: " + orderResult.error.message);
        setOrders([]);
      } else {
        setOrders((orderResult.data ?? []) as Order[]);
      }
      if (serviceResult.error) {
        failures.push("Services: " + serviceResult.error.message);
        setServices([]);
      } else {
        setServices((serviceResult.data ?? []) as Service[]);
      }
      if (auditResult.error) {
        failures.push("Audit logs: " + auditResult.error.message);
        setAudit([]);
      } else {
        setAudit((auditResult.data ?? []) as Audit[]);
      }
      if (diagnosticsResult.error) {
        failures.push("Provider preflight: " + diagnosticsResult.error.message);
        setDiagnostics([]);
        setGatewayDiagnostics(null);
        setDiagnosticsCheckedAt(null);
      } else {
        setDiagnostics((diagnosticsResult.data?.services ?? []) as ServiceDiagnostic[]);
        setGatewayDiagnostics((diagnosticsResult.data?.gateway ?? null) as GatewayDiagnostics | null);
        setDiagnosticsCheckedAt(typeof diagnosticsResult.data?.checkedAt === "string" ? diagnosticsResult.data.checkedAt : null);
      }
      setError(failures.join(" · "));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load Instant API operations. Check owner access and the Supabase connection.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  const counts = useMemo(() => orders.reduce<Record<string, number>>((acc, order) => {
    acc[order.status] = (acc[order.status] ?? 0) + 1;
    return acc;
  }, {}), [orders]);

  const filteredOrders = useMemo(() => {
    const term = query.trim().toLowerCase();
    return orders.filter(order => {
      const matchesStatus = statusFilter === "all" || order.status === statusFilter;
      const matchesText = !term || [order.id, order.service_slug, order.razorpay_order_id ?? "", order.razorpay_payment_id ?? "", order.provider_error_code ?? ""].join(" ").toLowerCase().includes(term);
      return matchesStatus && matchesText;
    });
  }, [orders, query, statusFilter]);

  const capturedOrders = orders.filter(order => capturedStatuses.has(order.status) && (Boolean(order.razorpay_payment_id) || Boolean(order.paid_at)));
  const capturedTotal = capturedOrders.reduce((sum, order) => sum + Number(order.customer_price || 0), 0);
  const knownProviderCost = capturedOrders.reduce((sum, order) => sum + Number(order.provider_cost_actual ?? order.provider_cost_at_order ?? 0), 0);
  const knownCostCount = capturedOrders.filter(order => order.provider_cost_actual !== null || order.provider_cost_at_order !== null).length;
  const attentionOrders = orders.filter(order => ["failed", "fulfillment_unknown", "refund_pending"].includes(order.status));
  const pendingRefunds = orders.filter(order => order.status === "refund_pending");
  const unknownOrders = orders.filter(order => order.status === "fulfillment_unknown");
  const completedRefunds = orders.filter(order => order.status === "refunded");
  const failedPaidOrders = orders.filter(order => order.status === "failed" && Boolean(order.razorpay_payment_id));
  const missingPaymentRefs = orders.filter(order => capturedStatuses.has(order.status) && !order.razorpay_payment_id);
  const filteredAudit = audit.filter(entry => !auditQuery.trim() || [entry.action, entry.entity_type, entry.entity_id ?? "", entry.actor_id ?? ""].join(" ").toLowerCase().includes(auditQuery.trim().toLowerCase()));

  const serviceHealth = services.map(service => {
    const serviceOrders = orders.filter(order => order.service_slug === service.slug);
    const completed = serviceOrders.filter(order => order.status === "succeeded").length;
    const failed = serviceOrders.filter(order => ["failed", "fulfillment_unknown", "refund_pending"].includes(order.status)).length;
    const latest = serviceOrders[0];
    const ready = diagnostics.find(item => item.slug === service.slug)?.ready ?? false;
    return { service, total: serviceOrders.length, completed, failed, latest, ready };
  });

  async function processOrReconcileRefund(order: Order, confirmProviderNotFulfilled = false) {
    if (!supabase || refundBusyId) return;
    if (order.status === "refunded" || order.refund_status === "processed") {
      setRefundError("");
      setRefundNotice(`Order ${shortId(order.id)} is already marked refunded. No further refund request was sent.`);
      await refresh();
      return;
    }
    const amount = inr(order.customer_price);
    const approved = window.confirm(
      confirmProviderNotFulfilled
        ? `You are confirming that the provider did NOT fulfil order ${order.id}. Only proceed after checking the provider dashboard/logs. The server will verify the captured Razorpay payment and existing refund history before issuing the full refund of ${amount}. Continue?`
        : `Confirm full refund/reconciliation for ${amount} on order ${order.id}? The server will verify the captured Razorpay payment and existing refund history.`
    );
    if (!approved) return;
    setRefundBusyId(order.id);
    setRefundError("");
    setRefundNotice("");
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("instant-api-gateway", {
        body: { action: "admin_refund", orderId: order.id, ...(confirmProviderNotFulfilled ? { confirmProviderNotFulfilled: true } : {}) },
      });
      if (invokeError) {
        let serverMessage = invokeError.message || "Refund request was rejected.";
        const response = (invokeError as typeof invokeError & { context?: Response }).context;
        if (response && typeof response.clone === "function") {
          try {
            const payload = await response.clone().json() as { error?: unknown; message?: unknown; status?: unknown };
            if (typeof payload.error === "string") serverMessage = payload.error;
            else if (typeof payload.message === "string") serverMessage = payload.message;
            if (response.status === 409 && /already.*refund|already.*refunded|refund.*processed/i.test(serverMessage)) {
              setRefundNotice(serverMessage + " No new refund was created.");
              await refresh();
              return;
            }
          } catch {
            // Preserve the SDK error message when the response is not JSON.
          }
        }
        throw new Error(serverMessage);
      }
      if (!data) throw new Error("Refund service returned no result.");
      if (data.error) throw new Error(String(data.error));
      setRefundNotice(
        data.status === "refunded"
          ? `Refund confirmed for order ${shortId(order.id)}. Razorpay reference: ${data.refundId || "recorded"}.`
          : `Refund remains pending for order ${shortId(order.id)}. Use reconciliation again to check its latest status.`
      );
      await refresh();
    } catch (reason) {
      setRefundError(reason instanceof Error ? reason.message : "Refund action could not be completed.");
      await refresh();
    } finally {
      setRefundBusyId(null);
    }
  }

  async function setServiceEnabled(item: ServiceDiagnostic, enabled: boolean) {
    if (!supabase || serviceBusySlug) return;
    if (enabled && !item.canEnable) {
      setServiceError("This service is blocked by one or more provider, authorization, credential, payment or pricing checks.");
      return;
    }
    const approved = window.confirm(
      enabled
        ? `Enable ${item.name} for customer checkout? The server will re-check every safety condition before activation.`
        : `Disable ${item.name} immediately for new customer checkouts? Existing orders will remain unchanged.`
    );
    if (!approved) return;
    setServiceBusySlug(item.slug);
    setServiceError("");
    setServiceNotice("");
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("instant-api-gateway", {
        body: { action: "admin_set_service_enabled", serviceSlug: item.slug, enabled },
      });
      if (invokeError) throw new Error(invokeError.message || "Service configuration update was rejected.");
      if (!data || data.error || data.success !== true) throw new Error(String(data?.error || "Service configuration update was not confirmed."));
      setServiceNotice(`${item.name} is now ${enabled ? "enabled" : "disabled"} for new customer orders.`);
      await refresh();
    } catch (reason) {
      setServiceError(reason instanceof Error ? reason.message : "Service configuration could not be updated.");
      await refresh();
    } finally {
      setServiceBusySlug(null);
    }
  }

  function downloadReconciliation() {
    const rows = [
      ["order_id", "service", "status", "customer_amount_inr", "provider_cost_at_order_inr", "provider_cost_actual_inr", "razorpay_order_id", "razorpay_payment_id", "paid_at", "created_at"],
      ...orders.map(order => [order.id, order.service_slug, order.status, String(order.customer_price), order.provider_cost_at_order == null ? "" : String(order.provider_cost_at_order), order.provider_cost_actual == null ? "" : String(order.provider_cost_actual), order.razorpay_order_id ?? "", order.razorpay_payment_id ?? "", order.paid_at ?? "", order.created_at]),
    ];
    const csv = rows.map(row => row.map(value => '"' + value.replaceAll('"', '""') + '"').join(",")).join("\\r\\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "instant-api-reconciliation.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return <section className="ia-operations" aria-label="Instant API operational modules">
    <style>{`
      /* Keep the light Operations Centre independent from the dark owner shell. */
      .ia-operations {
        isolation: isolate;
        color-scheme: light;
        color: #0f172a !important;
      }
      .ia-operations .ia-ops-section {
        color: #0f172a !important;
        background: #ffffff !important;
      }
      .ia-operations .ia-ops-table {
        width: 100%;
        color: #0f172a !important;
        background: #ffffff !important;
        border-collapse: separate;
        border-spacing: 0;
      }
      .ia-operations .ia-ops-table thead th {
        color: #334155 !important;
        background: #f1f5f9 !important;
        border-bottom: 1px solid #cbd5e1 !important;
        font-weight: 700;
      }
      .ia-operations .ia-ops-table tbody td {
        color: #0f172a !important;
        background: #ffffff !important;
        border-bottom: 1px solid #e2e8f0 !important;
        opacity: 1 !important;
      }
      .ia-operations .ia-ops-table tbody tr:nth-child(even) td {
        background: #f8fafc !important;
      }
      .ia-operations .ia-ops-table tbody tr:hover td {
        background: #eff6ff !important;
      }
      .ia-operations .ia-ops-table td small {
        color: #475569 !important;
        opacity: 1 !important;
      }
      .ia-operations .ia-ops-table td code {
        color: #1e293b !important;
        background: #f1f5f9 !important;
      }
      .ia-operations .ia-ops-search {
        color: #475569 !important;
        background: #ffffff !important;
        border: 1px solid #cbd5e1 !important;
      }
      .ia-operations .ia-ops-search input,
      .ia-operations .ia-ops-search input:focus {
        color: #0f172a !important;
        background: #ffffff !important;
        caret-color: #0f172a;
        -webkit-text-fill-color: #0f172a !important;
        opacity: 1 !important;
      }
      .ia-operations .ia-ops-search input::placeholder {
        color: #64748b !important;
        -webkit-text-fill-color: #64748b !important;
        opacity: 1 !important;
      }
      .ia-operations .ia-ops-filter-label select {
        color: #0f172a !important;
        background: #ffffff !important;
        border: 1px solid #cbd5e1 !important;
      }
      .ia-operations .ia-ops-status {
        opacity: 1 !important;
        filter: none !important;
      }
      .ia-operations .ia-ops-table-wrap {
        max-width: 100%;
        overflow-x: auto;
        overscroll-behavior-inline: contain;
        -webkit-overflow-scrolling: touch;
        background: #ffffff !important;
      }
      @media (max-width: 760px) {
        .ia-operations .ia-ops-table {
          min-width: 760px;
        }
        .ia-operations .ia-ops-table th,
        .ia-operations .ia-ops-table td {
          white-space: nowrap;
        }
      }
    `}</style>
    <div className="ia-ops-head">
      <div><span className="ia-eyebrow">LIVE OPERATIONS · OWNER ONLY</span><h2>API Operations Centre</h2><p>Order and financial references only. Customer input fields and encrypted request/result payloads are never loaded into this screen.</p></div>
      <button className="ia-button ia-button-muted" onClick={() => void refresh()} disabled={loading}><RefreshCw size={15}/>{loading ? "Refreshing…" : "Refresh all"}</button>
    </div>
    {error && <div className="ia-alert ia-error" role="alert"><AlertTriangle size={16}/>{error}</div>}
    {loading && <p className="ia-ops-muted" role="status">Loading operational records…</p>}
    {!loading && <>
      <div className="ia-ops-summary">
        <div><small>Orders loaded</small><b>{orders.length}</b></div>
        <div><small>Captured order value</small><b>{inr(capturedTotal)}</b></div>
        <div><small>Needs attention</small><b>{attentionOrders.length}</b></div>
        <div><small>Services enabled &amp; authorised</small><b>{services.filter(s => s.is_enabled && s.authorization_verified).length} / {services.length}</b></div>
      </div>

      <section className="ia-ops-section" id="ia-orders">
        <div className="ia-ops-title"><ClipboardList/><div><h3>Orders</h3><p>Latest {orders.length} records · search by order, service or payment reference</p></div></div>
        <div className="ia-ops-filters">
          <label className="ia-ops-search"><Search size={16}/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search order ID, service or payment reference" aria-label="Search Instant API orders"/></label>
          <label className="ia-ops-filter-label"><span>Status</span><select value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="all">All statuses ({orders.length})</option>{Object.entries(counts).sort(([a],[b]) => a.localeCompare(b)).map(([status,count]) => <option key={status} value={status}>{status.replaceAll("_"," ")} ({count})</option>)}</select></label>
        </div>
        <div className="ia-ops-table-wrap"><table className="ia-ops-table"><thead><tr><th>Order</th><th>Service</th><th>Amount</th><th>Provider cost</th><th>Status</th><th>Payment ref</th><th>Created</th><th>Details</th></tr></thead><tbody>
          {filteredOrders.map(order => <tr key={order.id}><td><code>{shortId(order.id)}</code></td><td>{order.service_slug}</td><td>{inr(order.customer_price)}</td><td>{inr(order.provider_cost_actual ?? order.provider_cost_at_order)} <small>{order.provider_cost_actual !== null ? "Actual" : order.provider_cost_at_order !== null ? "Quoted" : "—"}</small></td><td><span className={"ia-ops-status status-" + order.status}>{order.status.replaceAll("_", " ")}</span></td><td>{order.razorpay_payment_id ? order.razorpay_payment_id.slice(0, 13) + "…" : "—"}</td><td>{stamp(order.created_at)}</td><td><button className="ia-ops-link" onClick={() => setSelectedOrder(order)}>View</button></td></tr>)}
          {!filteredOrders.length && <tr><td colSpan={8}>No orders match this search and status filter.</td></tr>}
        </tbody></table></div>
        <p className="ia-ops-muted ia-ops-footnote">Showing up to 500 most recent orders. Sensitive customer inputs and decrypted results are deliberately excluded.</p>
      </section>

      <section className="ia-ops-section" id="ia-health">
        <div className="ia-ops-title"><Activity/><div><h3>API Health &amp; Service Readiness</h3><p>Configuration and real transaction outcomes. No paid or potentially billable provider test calls are sent automatically.</p></div></div>
        <div className="ia-ops-stats"><div><small>Configured services</small><b>{services.length}</b></div><div><small>Enabled &amp; authorised</small><b>{serviceHealth.filter(s => s.ready).length}</b></div><div><small>Orders needing attention</small><b>{attentionOrders.length}</b></div><div><small>Known provider cost</small><b>{inr(knownProviderCost)}</b></div></div>
        <div className="ia-ops-table-wrap"><table className="ia-ops-table"><thead><tr><th>Service</th><th>Provider</th><th>Configuration</th><th>Requests</th><th>Success</th><th>Attention</th><th>Last request</th><th>Last outcome</th></tr></thead><tbody>
          {serviceHealth.map(({service,total,completed,failed,latest,ready}) => <tr key={service.slug}><td>{service.name}</td><td>{service.provider_name || "Not configured"}</td><td><span className={"ia-ops-status " + (ready ? "status-succeeded" : "status-payment_pending")}>{ready ? "Configured" : "Not ready"}</span></td><td>{total}</td><td>{completed}</td><td>{failed}</td><td>{latest ? stamp(latest.created_at) : "No requests"}</td><td>{latest ? latest.provider_error_code || latest.status.replaceAll("_", " ") : "—"}</td></tr>)}
          {!services.length && <tr><td colSpan={8}>No service configuration found.</td></tr>}
        </tbody></table></div>
        <p className="ia-ops-warning"><Activity size={15}/> This panel reports configuration and observed order outcomes, not a live provider ping. A configured service is not proof that the provider is currently reachable.</p>
      </section>

      <section className="ia-ops-section" id="ia-provider-preflight">
        <div className="ia-ops-title"><ShieldCheck/><div><h3>Provider Configuration &amp; Preflight</h3><p>Server-side checks for approved endpoint, secret presence, owner authorization and pricing. No provider request or billable test is sent.</p></div></div>
        <p className="ia-ops-muted">Last checked: {diagnosticsCheckedAt ? stamp(diagnosticsCheckedAt) : "Not available"} · Pricing margin shown here is before Razorpay/payment fees. Provider URLs and credential names are fixed by the server allowlist, not editable in the browser.</p>
        {serviceError && <div className="ia-alert ia-error" role="alert"><AlertTriangle size={16}/>{serviceError}</div>}
        {serviceNotice && <div className="ia-alert ia-success" role="status">{serviceNotice}</div>}
        <div className="ia-ops-stats">
          <div><small>Supabase backend</small><b>{gatewayDiagnostics?.backendConfigured ? "Configured" : "Blocked"}</b></div>
          <div><small>Razorpay credentials</small><b>{gatewayDiagnostics?.razorpayConfigured ? "Configured" : "Blocked"}</b></div>
          <div><small>Data encryption key</small><b>{gatewayDiagnostics?.dataEncryptionConfigured ? "Configured" : "Blocked"}</b></div>
          <div><small>Rate limiting</small><b>{gatewayDiagnostics?.rateLimitConfigured ? "Configured" : "Blocked"}</b></div>
        </div>
        <div className="ia-ops-table-wrap"><table className="ia-ops-table"><thead><tr><th>Service</th><th>Provider</th><th>Enabled</th><th>Endpoint</th><th>Secret</th><th>Authorization</th><th>Price / cost</th><th>Preflight</th><th>Control</th></tr></thead><tbody>
          {diagnostics.map(item => <tr key={item.slug}>
            <td>{item.name}</td><td>{item.providerName || "Not set"}</td>
            <td><span className={"ia-ops-status " + (item.enabled ? "status-succeeded" : "status-payment_pending")}>{item.enabled ? "Enabled" : "Disabled"}</span></td>
            <td><span className={"ia-ops-status " + (item.endpointApproved ? "status-succeeded" : "status-refund_pending")}>{item.endpointApproved ? "Approved" : "Blocked"}</span></td>
            <td><span className={"ia-ops-status " + (item.secretConfigured ? "status-succeeded" : "status-refund_pending")}>{item.secretConfigured ? "Present" : "Missing"}</span></td>
            <td><span className={"ia-ops-status " + (item.authorizationVerified ? "status-succeeded" : "status-refund_pending")}>{item.authorizationVerified ? "Verified" : "Unverified"}</span></td>
            <td>{inr(item.customerPrice)} / {inr(item.providerCost)}<small>Margin: {inr(item.marginBeforePaymentFees)}</small></td>
            <td><span className={"ia-ops-status " + (item.ready ? "status-succeeded" : "status-refund_pending")}>{item.ready ? "Ready" : "Blocked"}</span>{item.blockers.length > 0 && <small>{item.blockers.join(" · ")}</small>}</td>
            <td><button className="ia-button ia-button-muted" type="button" onClick={() => void setServiceEnabled(item, !item.enabled)} disabled={serviceBusySlug !== null || (!item.enabled && !item.canEnable)}>{serviceBusySlug === item.slug ? "Saving…" : item.enabled ? "Disable" : item.canEnable ? "Enable" : "Blocked"}</button></td>
          </tr>)}
          {!diagnostics.length && <tr><td colSpan={9}>Preflight diagnostics unavailable. Refresh and verify owner access.</td></tr>}
        </tbody></table></div>
        <p className="ia-ops-warning"><AlertTriangle size={15}/> A ready preflight confirms configuration only. It does not guarantee provider uptime, result availability, lawful access or profit after payment fees. Never enable a service solely because its endpoint responds.</p>
      </section>

      <section className="ia-ops-section" id="ia-reconciliation">
        <div className="ia-ops-title"><Wallet/><div><h3>Reconciliation</h3><p>Compare stored order, captured-payment and provider-cost references. This is not a bank settlement confirmation.</p></div></div>
        <div className="ia-ops-stats"><div><small>Captured payment records</small><b>{capturedOrders.length}</b></div><div><small>Captured customer value</small><b>{inr(capturedTotal)}</b></div><div><small>Orders with known provider cost</small><b>{knownCostCount}</b></div><div><small>Missing payment references</small><b>{missingPaymentRefs.length}</b></div></div>
        <div className="ia-ops-reconcile-actions"><button className="ia-button ia-button-muted" onClick={downloadReconciliation}><Download size={15}/> Export CSV</button><span>Export contains order/payment references and amounts only; no customer request data.</span></div>
        <div className="ia-ops-table-wrap"><table className="ia-ops-table"><thead><tr><th>Order</th><th>Order ref</th><th>Payment ref</th><th>Amount</th><th>Provider cost (actual / quoted)</th><th>Paid at</th><th>Fulfilled at</th><th>Check</th></tr></thead><tbody>
          {orders.filter(order => order.razorpay_order_id || order.razorpay_payment_id || capturedStatuses.has(order.status)).map(order => {
            const issue = capturedStatuses.has(order.status) && !order.razorpay_payment_id;
            return <tr key={order.id}><td><code>{shortId(order.id)}</code></td><td>{order.razorpay_order_id || "Missing"}</td><td>{order.razorpay_payment_id || "Missing"}</td><td>{inr(order.customer_price)}</td><td>{inr(order.provider_cost_actual ?? order.provider_cost_at_order)} <small>{order.provider_cost_actual !== null ? "Actual" : order.provider_cost_at_order !== null ? "Quoted" : "—"}</small></td><td>{stamp(order.paid_at)}</td><td>{stamp(order.fulfilled_at)}</td><td><span className={"ia-ops-status " + (issue ? "status-refund_pending" : "status-succeeded")}>{issue ? "Review" : "Recorded"}</span></td></tr>;
          })}
          {!orders.length && <tr><td colSpan={8}>No payment records available for reconciliation.</td></tr>}
        </tbody></table></div>
        <p className="ia-ops-warning"><AlertTriangle size={15}/> Settlement matching against the Razorpay dashboard or bank statement is still a manual verification step; this database does not contain a verified settlement feed.</p>
      </section>

      <section className="ia-ops-section" id="ia-audit">
        <div className="ia-ops-title"><FileClock/><div><h3>Audit Logs</h3><p>Recent matching entries from the existing owner audit log.</p></div></div>
        <label className="ia-ops-search"><Search size={16}/><input value={auditQuery} onChange={event => setAuditQuery(event.target.value)} placeholder="Filter action, entity or actor" aria-label="Filter Instant API audit logs"/></label>
        <div className="ia-ops-table-wrap"><table className="ia-ops-table"><thead><tr><th>Time</th><th>Action</th><th>Entity</th><th>Entity ID</th><th>Actor</th></tr></thead><tbody>
          {filteredAudit.map(entry => <tr key={entry.id}><td>{stamp(entry.created_at)}</td><td>{entry.action}</td><td>{entry.entity_type}</td><td>{entry.entity_id || "—"}</td><td>{entry.actor_id ? shortId(entry.actor_id) : "System / removed user"}</td></tr>)}
          {!filteredAudit.length && <tr><td colSpan={5}>No matching Instant API audit events found.</td></tr>}
        </tbody></table></div>
      </section>

      <section className="ia-ops-section" id="ia-refunds">
        <div className="ia-ops-title"><RotateCcw/><div><h3>Refunds &amp; Reconciliation</h3><p>Owner-only Razorpay refund requests with payment verification, refund-history checks and a stable idempotency key.</p></div></div>
        {refundError && <div className="ia-alert ia-error" role="alert"><AlertTriangle size={16}/>{refundError}</div>}
        {refundNotice && <div className="ia-alert ia-success" role="status">{refundNotice}</div>}
        <div className="ia-ops-stats"><div><small>Awaiting refund</small><b>{pendingRefunds.length}</b></div><div><small>Failed paid orders to review</small><b>{failedPaidOrders.length}</b></div><div><small>Recorded as refunded</small><b>{completedRefunds.length}</b></div><div><small>Pending refund value</small><b>{inr(pendingRefunds.reduce((sum,order)=>sum+Number(order.customer_price),0))}</b></div></div>
        <div className="ia-ops-table-wrap"><table className="ia-ops-table"><thead><tr><th>Order</th><th>Service</th><th>Amount</th><th>Payment ref</th><th>Refund ref</th><th>Status</th><th>Reason</th><th>Action</th></tr></thead><tbody>
          {[...pendingRefunds, ...unknownOrders, ...failedPaidOrders, ...completedRefunds].map(order => <tr key={order.id}><td><code>{shortId(order.id)}</code></td><td>{order.service_slug}</td><td>{inr(order.customer_price)}</td><td>{order.razorpay_payment_id || "Missing"}</td><td>{order.razorpay_refund_id || "Not recorded"}</td><td>{order.refund_status || order.status.replaceAll("_", " ")}</td><td>{order.provider_error_code || "—"}</td><td>{order.status === "refund_pending" ? <button className="ia-button ia-button-muted" onClick={() => void processOrReconcileRefund(order)} disabled={refundBusyId !== null}>{refundBusyId === order.id ? "Checking…" : "Process / reconcile"}</button> : (order.status === "fulfillment_unknown" || (order.status === "failed" && Boolean(order.razorpay_payment_id))) ? <button className="ia-button ia-button-muted" onClick={() => void processOrReconcileRefund(order, true)} disabled={refundBusyId !== null}>{refundBusyId === order.id ? "Checking…" : "Review / refund"}</button> : <button className="ia-ops-link" onClick={() => setSelectedOrder(order)}>View</button>}</td></tr>)}
          {!pendingRefunds.length && !unknownOrders.length && !failedPaidOrders.length && !completedRefunds.length && <tr><td colSpan={8}>No refund or timeout reconciliation cases recorded.</td></tr>}
        </tbody></table></div>
        <p className="ia-ops-warning"><AlertTriangle size={15}/> Each action re-checks Razorpay's captured payment and refund history. Existing matching refunds are synchronized instead of recreated. An uncertain request reuses its original idempotency key. Never treat a pending status as settled until Razorpay confirms processing.</p>
      </section>
    </>}

    {selectedOrder && <div className="ia-ops-modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setSelectedOrder(null); }}>
      <section className="ia-ops-modal" role="dialog" aria-modal="true" aria-labelledby="ia-order-detail-title">
        <header><div><span className="ia-eyebrow">SAFE ORDER DETAILS</span><h3 id="ia-order-detail-title">Order {shortId(selectedOrder.id)}</h3></div><button type="button" aria-label="Close order details" onClick={() => setSelectedOrder(null)}><X size={18}/></button></header>
        <dl>
          <div><dt>Order ID</dt><dd>{selectedOrder.id}</dd></div>
          <div><dt>Service</dt><dd>{selectedOrder.service_slug}</dd></div>
          <div><dt>Status</dt><dd>{selectedOrder.status.replaceAll("_"," ")}</dd></div>
          <div><dt>Customer amount</dt><dd>{inr(selectedOrder.customer_price)}</dd></div>
          <div><dt>Provider cost at order</dt><dd>{inr(selectedOrder.provider_cost_at_order)}</dd></div>
          <div><dt>Provider cost actual</dt><dd>{inr(selectedOrder.provider_cost_actual)}</dd></div>
          <div><dt>Razorpay order reference</dt><dd>{selectedOrder.razorpay_order_id || "Not recorded"}</dd></div>
          <div><dt>Razorpay payment reference</dt><dd>{selectedOrder.razorpay_payment_id || "Not recorded"}</dd></div>
          <div><dt>Razorpay refund reference</dt><dd>{selectedOrder.razorpay_refund_id || "Not recorded"}</dd></div>
          <div><dt>Refund status</dt><dd>{selectedOrder.refund_status || "Not recorded"}</dd></div>
          <div><dt>Provider error code</dt><dd>{selectedOrder.provider_error_code || "None recorded"}</dd></div>
          <div><dt>Created</dt><dd>{stamp(selectedOrder.created_at)}</dd></div>
          <div><dt>Paid</dt><dd>{stamp(selectedOrder.paid_at)}</dd></div>
          <div><dt>Fulfilled</dt><dd>{stamp(selectedOrder.fulfilled_at)}</dd></div>
        </dl>
        <p>Personal input fields, lawful-purpose text, retrieval tokens and encrypted request/result payloads are not accessible from this detail view.</p>
        <button className="ia-button ia-button-muted" onClick={() => setSelectedOrder(null)}>Close</button>
      </section>
    </div>}
  </section>;
}
