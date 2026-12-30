import { useCallback, useEffect, useState } from "react";
import { Check, Clock3, CreditCard, LoaderCircle, RefreshCw, Sparkles } from "lucide-react";
import { callFunction, supabase } from "../lib/supabase";
import "./smart-shop-plans.css";

type Plan = {
  code: string;
  name: string;
  price_paise: number;
  duration_days: number | null;
  features: Record<string, unknown>;
};

type CashRequest = { id: string; plan_code: string; amount_paise: number; status: "pending" | "paid" | "rejected" | "cancelled"; created_at: string };

type PaymentRecord = {
  plan_code: string;
  purchase_type: "plan" | "service_addon";
  amount_paise: number;
  status: "pending" | "paid" | "failed" | "refunded";
  created_at: string;
  paid_at: string | null;
  provider_payment_id: string | null;
};

const STANDARD_PAID_PLANS: Plan[] = [
  { code: "basic", name: "Basic", price_paise: 29900, duration_days: 365, features: { qr_styles: 2, svg_downloads: true, print_exports: true, description: "Premium branded QR, SVG and A4 print-ready downloads" } },
  { code: "starter", name: "Starter", price_paise: 49900, duration_days: 365, features: { analytics: true, analytics_days: 30, qr_styles: 2, svg_downloads: true, print_exports: true, description: "Everything in Basic plus 30-day scan analytics" } },
  { code: "pro", name: "Pro", price_paise: 99900, duration_days: 365, features: { analytics: true, analytics_days: 365, qr_styles: 2, svg_downloads: true, print_exports: true, priority_support: true, description: "Everything in Starter plus 12-month scan history and priority support" } },
  { code: "business", name: "Business", price_paise: 199900, duration_days: 365, features: { analytics: true, analytics_days: 365, qr_styles: 2, svg_downloads: true, print_exports: true, priority_support: true, assisted_setup: true, description: "Everything in Pro plus assisted business setup" } },
];

type CheckoutOrder = {
  orderId: string;
  amount: number;
  currency: string;
  keyId: string;
  planName: string;
  shopName?: string;
  contact?: string;
  alreadyPaid?: boolean;
};


async function loadRazorpay() {
  if (window.Razorpay) return;
  await new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-smart-shop-razorpay="true"]');
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("Payment checkout could not load.")), { once: true });
      if (window.Razorpay) resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.dataset.smartShopRazorpay = "true";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Payment checkout could not load."));
    document.body.appendChild(script);
  });
  if (!window.Razorpay) throw new Error("Payment checkout could not be initialized.");
}

function rupees(paise: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(paise / 100);
}

function featureLines(plan: Plan) {
  const features = plan.features ?? {};
  const lines: string[] = [];
  if (typeof features.description === "string") lines.push(features.description);
  if (features.qr_styles === 2) lines.push("Logo-centred and premium branded QR designs");
  if (features.svg_downloads === true) lines.push("SVG vector QR downloads");
  if (features.print_exports === true) lines.push("A4 print-ready QR layout");
  if (features.analytics === true) lines.push(`${features.analytics_days === 365 ? "12-month" : "30-day"} privacy-friendly scan analytics`);
  if (features.priority_support === true) lines.push("Priority support");
  if (features.assisted_setup === true) lines.push("Assisted business setup");
  return lines;
}

export default function SmartShopPlans({ shopId, planCode, planExpiresAt, serviceExpiresAt, onEntitlementChange }: {
  shopId: string; planCode: string; planExpiresAt?: string | null; serviceExpiresAt?: string | null;
  onEntitlementChange?: (planCode: string) => void;
}) {
  const [plans, setPlans] = useState<Plan[]>(STANDARD_PAID_PLANS);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [cashRequest, setCashRequest] = useState<CashRequest | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [catalogueNotice, setCatalogueNotice] = useState("");
  const [activePlan, setActivePlan] = useState(planCode);
  const [planExpiry, setPlanExpiry] = useState(planExpiresAt ?? null);
  const [planActive, setPlanActive] = useState(false);
  const [serviceExpiry, setServiceExpiry] = useState(serviceExpiresAt ?? null);
  const [serviceActive, setServiceActive] = useState(false);
  const [lastOrder, setLastOrder] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!supabase) return;
    const [entitlementResult, plansResult, paymentsResult, cashResult] = await Promise.all([
      supabase.rpc("get_shop_entitlement", { p_shop_id: shopId }),
      supabase.from("shop_plans").select("code,name,price_paise,duration_days,features").eq("is_active", true).order("price_paise"),
      supabase.from("shop_payment_orders")
        .select("plan_code,purchase_type,amount_paise,status,created_at,paid_at,provider_payment_id")
        .eq("shop_id", shopId).order("created_at", { ascending: false }).limit(5),
      supabase.from("shop_cash_payment_requests").select("id,plan_code,amount_paise,status,created_at").eq("shop_id", shopId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    ]);
    const entitlement = entitlementResult.data;
    const rows = plansResult.data;
    const paymentRows = paymentsResult.data;
    if (entitlement) {
      setActivePlan(entitlement.plan_code ?? "pending");
      onEntitlementChange?.(entitlement.plan_code ?? "pending");
      setPlanExpiry(entitlement.plan_expires_at ?? null);
      setPlanActive(entitlement.plan_active === true);
      setServiceExpiry(entitlement.service_addon_expires_at ?? null);
      setServiceActive(entitlement.service_active === true);
    }
    if (rows?.length) { setPlans(rows as Plan[]); setCatalogueNotice(""); }
    else { setPlans(STANDARD_PAID_PLANS); setCatalogueNotice("The live plan catalogue could not be loaded. Standard plans are shown; final prices and availability are checked securely before checkout."); }
    if (paymentRows) setPayments(paymentRows as PaymentRecord[]);
    if (!cashResult.error) setCashRequest(cashResult.data as CashRequest | null);
  }, [shopId, onEntitlementChange]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  async function waitForWebhook(orderId: string) {
    if (!supabase) return;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      await new Promise(resolve => window.setTimeout(resolve, 2000));
      const { data } = await supabase.from("shop_payment_orders").select("status").eq("provider_order_id", orderId).maybeSingle();
      if (data?.status === "paid") {
        await refresh();
        setNotice("Payment verified. Your Smart Shop purchase is now active.");
        setLastOrder(null);
        setBusy(null);
        return;
      }
    }
    setLastOrder(orderId);
    setNotice("Payment submitted. Activation is waiting for Razorpay's verified payment webhook. You can safely refresh the status; do not pay again.");
    setBusy(null);
  }

  async function purchase(purchaseType: "plan" | "service_addon", selectedPlan: string) {
    if (!supabase || busy) return;
    setBusy(selectedPlan);
    setNotice("");
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error("Your sign-in session expired. Please sign in again.");
      const order = await callFunction<CheckoutOrder>("smart-shop-checkout", {
        action: "create_order", shopId, purchaseType, planCode: selectedPlan,
      }, token);
      if (order.alreadyPaid) {
        setNotice("Razorpay already reports this order as paid. Checking server confirmation; please do not pay again.");
        await waitForWebhook(order.orderId);
        return;
      }
      await loadRazorpay();
      const RazorpayCheckout = window.Razorpay;
      if (!RazorpayCheckout) throw new Error("Payment checkout could not be initialized.");
      const checkout = new RazorpayCheckout({
        key: order.keyId, amount: order.amount, currency: order.currency,
        name: "BABA'S SMART SHOP QR", description: `${order.planName} · ${purchaseType === "service_addon" ? "Monthly servicing" : "Annual plan"}`,
        order_id: order.orderId, prefill: { contact: order.contact },
        theme: { color: "#00d4e8" },
        handler: () => {
          setNotice("Payment submitted. Verifying payment status with the server…");
          void waitForWebhook(order.orderId);
        },
        modal: { ondismiss: () => { setBusy(null); setNotice("Payment window closed. If you completed payment, check the payment status before trying again."); } },
      });
      checkout.open();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not start payment.");
      setBusy(null);
    }
  }

  async function requestCashPayment(selectedPlan: string) {
    if (!supabase || busy || activePlan !== "pending" || cashRequest?.status === "pending") return;
    setBusy("cash-" + selectedPlan);
    setNotice("");
    try {
      const { data, error } = await supabase.rpc("request_shop_cash_payment", { p_shop_id: shopId, p_plan_code: selectedPlan });
      if (error) throw error;
      if (!data?.requested || !data?.request_id) throw new Error("Cash payment request could not be recorded.");
      setCashRequest({ id: data.request_id, plan_code: data.plan_code, amount_paise: data.amount_paise, status: data.status, created_at: new Date().toISOString() });
      setNotice("Cash payment request submitted. Your shop remains private and inactive until BABA'S CYBER CAFE confirms receipt. Do not pay online for this same plan while this request is pending.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Cash payment request could not be submitted.");
    } finally { setBusy(null); }
  }
  async function checkStatus() {
    if (!lastOrder || !supabase) { await refresh(); return; }
    setBusy("refresh");
    const { data } = await supabase.from("shop_payment_orders").select("status").eq("provider_order_id", lastOrder).maybeSingle();
    if (data?.status === "paid") {
      setLastOrder(null);
      setNotice("Payment verified and activated.");
    } else {
      setNotice("Payment is not yet confirmed by Razorpay. Please do not pay again.");
    }
    await refresh();
    setBusy(null);
  }

  const paidPlans = plans.filter(plan => ["basic", "starter", "pro", "business"].includes(plan.code));
  const servicePlan = plans.find(plan => plan.code === "service_monthly");
  const activeName = plans.find(plan => plan.code === activePlan)?.name ?? activePlan;
  

  return <section className="smartplans-card">
    <div className="smartplans-heading"><div><span className="smartplans-kicker">PLANS &amp; SERVICING</span><h2>Choose your shop plan</h2><p>Your shop stays private in the payment waitlist. Public access and QR activation begin only after Razorpay verifies your annual plan payment.</p></div><span className="smartplans-icon"><Sparkles size={22}/></span></div>
    <div className="smartplans-current">
      <div><small>Current plan</small><b>{planActive ? activeName : activePlan === "expired" ? "Expired" : "Awaiting payment"}</b>{planActive && planExpiry && <span>Valid until {new Date(planExpiry).toLocaleDateString("en-IN")}</span>}</div>
      <div><small>Monthly servicing</small><b>{serviceActive ? "Active" : "Not subscribed"}</b>{serviceActive && serviceExpiry && <span>Until {new Date(serviceExpiry).toLocaleDateString("en-IN")}</span>}</div>
      <button type="button" className="smartplans-refresh" onClick={()=>void refresh()} aria-label="Refresh plan status"><RefreshCw size={15}/></button>
    </div>
    {catalogueNotice && <div className="smartplans-notice" role="status">{catalogueNotice} <button type="button" onClick={()=>void refresh()}>Retry</button></div>}
    <div className="smartplans-grid">
      {paidPlans.map((plan) => <article className={plan.code === "pro" ? "smartplans-plan smartplans-featured" : "smartplans-plan"} key={plan.code}>
        {plan.code === "pro" && <span className="smartplans-popular">POPULAR</span>}
        <h3>{plan.name}</h3><div className="smartplans-price">{rupees(plan.price_paise)}<small>/year</small></div>
        <ul>{featureLines(plan).map(line=><li key={line}><Check size={14}/>{line}</li>)}</ul>
        <button type="button" disabled={Boolean(busy) || (planActive && activePlan !== plan.code) || Boolean(cashRequest?.status === "pending")} onClick={()=>void purchase("plan",plan.code)}>
          {busy === plan.code ? <LoaderCircle className="smartplans-spin" size={16}/> : <CreditCard size={16}/>}
          {activePlan === plan.code && planActive ? "Renew plan" : planActive ? "Available after expiry" : "Choose plan"}
        </button>
        {activePlan === "pending" && <button type="button" className="smartplans-cash-button" disabled={Boolean(busy) || Boolean(cashRequest?.status === "pending")} onClick={()=>void requestCashPayment(plan.code)}>
          {busy === "cash-" + plan.code ? <LoaderCircle className="smartplans-spin" size={16}/> : <Clock3 size={16}/>}
          {cashRequest?.status === "pending" ? (cashRequest.plan_code === plan.code ? "Cash request pending" : "Cash request already pending") : "Pay by cash"}
        </button>}
      </article>)}
    </div>
    {servicePlan && planActive && <div className="smartplans-addon">
      <div><span className="smartplans-addon-label"><Clock3 size={15}/> OPTIONAL ADD-ON</span><h3>Monthly shop servicing</h3>
        <p>Shop profile and contact edits, QR design assistance, promotional copy updates and basic support.</p>
      </div>
      <div className="smartplans-addon-action"><b>{rupees(servicePlan.price_paise)}<small>/month</small></b>
        <button type="button" disabled={Boolean(busy)} onClick={()=>void purchase("service_addon",servicePlan.code)}>
          {busy === servicePlan.code ? <LoaderCircle className="smartplans-spin" size={16}/> : <CreditCard size={16}/>}
          {serviceActive ? "Extend servicing" : "Add servicing"}
        </button>
      </div>
      {serviceActive && <a className="smartplans-service-link" href={`https://wa.me/917006865909?text=${encodeURIComponent("Hello BABA'S CYBER CAFE, my Smart Shop QR monthly servicing is active. Please help me with a shop update.")}`} target="_blank" rel="noreferrer">Request a service update on WhatsApp</a>}
    </div>}
    {cashRequest?.status === "pending" && <div className="smartplans-notice" role="status">Cash payment pending: {plans.find(plan => plan.code === cashRequest.plan_code)?.name ?? cashRequest.plan_code} · {rupees(cashRequest.amount_paise)}. Your shop will activate only after an administrator confirms receipt.</div>}
    {payments.length > 0 && <div className="smartplans-history">
      <h3>Recent payments</h3>
      <div className="smartplans-history-list">
        {payments.map((payment, index) => {
          const title = payment.purchase_type === "service_addon" ? "Monthly servicing" : plans.find(plan => plan.code === payment.plan_code)?.name ?? payment.plan_code;
          const date = payment.paid_at ?? payment.created_at;
          return <div className="smartplans-history-row" key={`${payment.plan_code}-${payment.created_at}-${index}`}>
            <div><b>{title}</b><small>{new Date(date).toLocaleString("en-IN")}</small>{payment.provider_payment_id && <small>Payment ID: {payment.provider_payment_id.slice(-8)}</small>}</div>
            <div><b>{rupees(payment.amount_paise)}</b><span className={`smartplans-status smartplans-status-${payment.status}`}>{payment.status === "paid" ? "Paid" : payment.status === "pending" ? "Awaiting confirmation" : payment.status}</span></div>
          </div>;
        })}
      </div>
    </div>}
    {notice && <div className="smartplans-notice" role="status">{notice}{lastOrder && <button type="button" onClick={()=>void checkStatus()} disabled={busy === "refresh"}>{busy === "refresh" ? "Checking…" : "Check payment status"}</button>}</div>}
    <p className="smartplans-footnote">Secure Razorpay checkout · INR · No UPI PIN is requested here. Annual plans are prepaid for 365 days and manually renewed; no automatic charges. Activation occurs only after server verification. Servicing is prepaid for 30 days, does not auto-renew, and never affects your permanent shop QR.</p>
  </section>;
}
