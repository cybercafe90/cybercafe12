import { useEffect, useMemo, useState } from "react";
import { ArrowRight, BadgeCheck, CarFront, CheckCircle2, CircleHelp, CreditCard, FileCheck2, IdCard, LoaderCircle, MessageCircle, Search, ShieldCheck, Vote, X } from "lucide-react";
import { Link } from "react-router-dom";
import { callFunction } from "../lib/supabase";
import "./InstantApiCustomerPortal.css";

type Service = { slug: string; name: string; description: string; customer_price: number; is_enabled: boolean; is_featured?: boolean; sort_order?: number };
type GatewayResult = { services?: Service[]; orderId?: string; retrievalToken?: string; razorpayOrderId?: string; amount?: number; currency?: string; keyId?: string; status?: string; result?: unknown; error?: string };
type ActiveOrder = {
  orderId: string;
  retrievalToken: string;
  razorpayOrderId: string;
  razorpayPaymentId?: string;
  razorpaySignature?: string;
};
const ACTIVE_ORDER_SESSION_KEY = "baba-instant-api-active-order";
function readSavedActiveOrder(): ActiveOrder | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(ACTIVE_ORDER_SESSION_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as { order?: ActiveOrder; savedAt?: number };
    if (!saved.order || typeof saved.savedAt !== "number" || !Number.isFinite(saved.savedAt) || Date.now() - saved.savedAt > 24 * 60 * 60 * 1000) {
      sessionStorage.removeItem(ACTIVE_ORDER_SESSION_KEY);
      return null;
    }
    const order = saved.order;
    if (typeof order.orderId !== "string" || typeof order.retrievalToken !== "string" ||
        typeof order.razorpayOrderId !== "string") return null;
    return order;
  } catch {
    try { sessionStorage.removeItem(ACTIVE_ORDER_SESSION_KEY); } catch { /* session storage may be unavailable */ }
    return null;
  }
}
declare global { interface Window { Razorpay?: new (options: Record<string, unknown>) => { open: () => void }; } }

const iconFor = (slug: string) => slug.includes("voter") ? Vote : slug.includes("vehicle") || slug.includes("vahan") ? CarFront : slug.includes("pan") ? CreditCard : slug.includes("licence") ? IdCard : FileCheck2;
const money = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);
const fields: Record<string, { name: string; label: string; placeholder: string; type?: string; maxLength?: number; pattern?: string; autoCapitalize?: string; options?: string[] }[]> = {
  "voter-mobile-link": [{ name: "epic_no", label: "Voter EPIC number", placeholder: "10-character EPIC number", maxLength: 10, pattern: "[A-Za-z0-9]{10}", autoCapitalize: "characters" }, { name: "mobile_no", label: "Mobile number", placeholder: "10-digit mobile number", type: "tel", maxLength: 10, pattern: "[0-9]{10}" }],
  "aadhaar-to-pan": [{ name: "aadhaar_number", label: "12-digit Aadhaar number", placeholder: "Enter 12-digit Aadhaar number", maxLength: 12, pattern: "[0-9]{12}", type: "tel" }],
  "pan-details": [{ name: "pan", label: "PAN number", placeholder: "10-character PAN number", type: "text", maxLength: 10, pattern: "[A-Za-z]{5}[0-9]{4}[A-Za-z]", autoCapitalize: "characters" }],
  "learner-licence-pdf": [{ name: "idNumber", label: "LL application / ID number", placeholder: "Enter Learner Licence application number", maxLength: 25, pattern: "[A-Za-z0-9/-]{5,25}", autoCapitalize: "characters" }],
  "vehicle-rc-pdf": [{ name: "vehicle_number", label: "Vehicle registration number", placeholder: "Enter RC number", maxLength: 15, pattern: "[A-Za-z]{2}[0-9]{1,2}[A-Za-z]{1,3}[0-9]{1,4}", autoCapitalize: "characters" }, { name: "type", label: "RC card type", placeholder: "Choose card type", type: "select", options: ["nonchip", "chip"] }],
  "driving-licence-hd-pdf": [{ name: "dl", label: "Driving licence number", placeholder: "Enter DL number" }, { name: "dob", label: "Date of birth", placeholder: "DD-MM-YYYY" }],
  "vahan-to-mobile": [{ name: "vrn", label: "Vehicle registration number", placeholder: "Enter vehicle number" }],
};

async function loadRazorpay() {
  if (window.Razorpay) return;
  await new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-razorpay-checkout="true"]');
    if (existing?.dataset.failed === "true") existing.remove();
    else if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("Payment checkout could not load.")), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true; script.dataset.razorpayCheckout = "true";
    script.onload = () => { script.dataset.loaded = "true"; resolve(); };
    script.onerror = () => { script.dataset.failed = "true"; reject(new Error("Payment checkout could not load.")); };
    document.body.appendChild(script);
  });
}

export default function InstantApiCustomerPortal() {
  const [services, setServices] = useState<Service[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("Connecting to the secure service catalogue…");
  const [selected, setSelected] = useState<Service | null>(null);
  const [input, setInput] = useState<Record<string, string>>({});
  const [consent, setConsent] = useState(false);
  const [lawfulPurpose, setLawfulPurpose] = useState("");
  const [busy, setBusy] = useState(false);
  const [activeOrder, setActiveOrder] = useState<ActiveOrder | null>(() => readSavedActiveOrder());
  const [orderRef, setOrderRef] = useState(() => readSavedActiveOrder()?.orderId || "");
  const [orderStatus, setOrderStatus] = useState("");
  const [result, setResult] = useState<unknown>(null);
  const [pdfObjectUrl, setPdfObjectUrl] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (activeOrder) {
      try { sessionStorage.setItem(ACTIVE_ORDER_SESSION_KEY, JSON.stringify({ order: activeOrder, savedAt: Date.now() })); } catch { /* order tracking still works in the current page */ }
    } else {
      try { sessionStorage.removeItem(ACTIVE_ORDER_SESSION_KEY); } catch { /* session storage may be unavailable */ }
    }
  }, [activeOrder]);

  useEffect(() => {
    let active = true;
    callFunction<GatewayResult>("instant-api-gateway", { action: "catalog" })
      .then((response) => {
        if (!active) return;
        const rows = Array.isArray(response.services) ? response.services.filter(item => item.is_enabled === true) : [];
        setServices(rows);
        setNotice(rows.length ? "" : "Instant API services are temporarily paused while provider connections are being verified. No payment will be taken.");
      })
      .catch(() => { if (active) setNotice("Secure service gateway is not connected. Checkout is temporarily unavailable."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!activeOrder || ["succeeded", "refunded", "failed"].includes(orderStatus)) return;
    let cancelled = false;
    let timer: number | undefined;
    let attempts = 0;
    const poll = async () => {
      if (cancelled || attempts >= 24) return;
      attempts += 1;
      try {
        let tracked: GatewayResult;
        if (orderStatus === "payment_verification_pending" &&
            activeOrder.razorpayPaymentId && activeOrder.razorpaySignature) {
          tracked = await callFunction<GatewayResult>("instant-api-gateway", {
            action: "verify_payment",
            orderId: activeOrder.orderId,
            retrievalToken: activeOrder.retrievalToken,
            razorpayOrderId: activeOrder.razorpayOrderId,
            razorpayPaymentId: activeOrder.razorpayPaymentId,
            razorpaySignature: activeOrder.razorpaySignature,
          });
        } else if (!orderStatus || orderStatus === "payment_pending" || orderStatus === "payment_verification_pending") {
          tracked = await callFunction<GatewayResult>("instant-api-gateway", {
            action: "reconcile_payment",
            orderId: activeOrder.orderId,
            retrievalToken: activeOrder.retrievalToken,
          });
        } else {
          tracked = await callFunction<GatewayResult>("instant-api-gateway", {
            action: "retrieve_order",
            orderId: activeOrder.orderId,
            retrievalToken: activeOrder.retrievalToken,
          });
        }
        if (cancelled) return;
        const nextStatus = tracked.status || "processing";
        setOrderStatus(nextStatus);
        if (nextStatus === "succeeded") {
          const completed = tracked.result !== undefined ? tracked : await callFunction<GatewayResult>("instant-api-gateway", {
            action: "retrieve_order",
            orderId: activeOrder.orderId,
            retrievalToken: activeOrder.retrievalToken,
          });
          setResult(completed.result ?? null);
          setNotice("Your service result is ready.");
          return;
        }
        if (nextStatus === "fulfillment_unknown") {
          setNotice("Your payment is recorded, but the provider has not confirmed the result. Do not pay again. Our support team can reconcile this order.");
        } else if (nextStatus === "refund_pending") {
          setNotice("The provider could not confirm completion. Your payment is under refund reconciliation. Do not place another payment for this order.");
        } else if (nextStatus === "refunded") {
          setNotice("The refund has been confirmed by the payment gateway.");
          return;
        } else {
          setNotice("Payment received. Your request is being processed securely. You do not need to pay again.");
        }
      } catch {
        if (!cancelled) setNotice("We are checking your order status. Keep this order reference and do not pay again.");
      }
      if (!cancelled) timer = window.setTimeout(poll, Math.min(30000, 2500 * (2 ** Math.min(attempts, 4))));
    };
    timer = window.setTimeout(poll, 2500);
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [activeOrder, orderStatus]);

  const resultObject = result && typeof result === "object" && !Array.isArray(result) ? result as Record<string, unknown> : null;
  const nestedResult = resultObject?.data && typeof resultObject.data === "object" ? resultObject.data as Record<string, unknown> : null;
  const pdfBase64 = [resultObject?.pdf_base64, resultObject?.pdf, nestedResult?.pdf_base64, nestedResult?.pdf].find(value => typeof value === "string" && value.length > 100) as string | undefined;
  const pdfUrl = [resultObject?.customer_document_url, resultObject?.pdf_url, nestedResult?.customer_document_url, nestedResult?.pdf_url].find(value => typeof value === "string" && value.startsWith("https://")) as string | undefined;
  useEffect(() => {
    if (!pdfBase64) {
      setPdfObjectUrl("");
      return;
    }
    let objectUrl = "";
    try {
      const encoded = pdfBase64.replace(/^data:application\/pdf;base64,/i, "");
      const binary = atob(encoded);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
      if (new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") throw new Error("Invalid PDF signature.");
      objectUrl = URL.createObjectURL(new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" }));
      setPdfObjectUrl(objectUrl);
    } catch {
      setPdfObjectUrl("");
    }
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [pdfBase64]);
  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    return services.filter(item => !term || [item.name, item.description, item.slug].join(" ").toLowerCase().includes(term));
  }, [query, services]);

  function openService(service: Service) {
    if (activeOrder && !["succeeded", "refunded"].includes(orderStatus)) {
      setNotice("Please check your existing paid or pending order before starting another checkout. This prevents duplicate payments.");
      return;
    }
    setSelected(service); setInput({}); setConsent(false); setLawfulPurpose(""); setError(""); setResult(null); setOrderStatus(""); setOrderRef(""); setActiveOrder(null);
  }

  async function checkout(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || busy) return;
    if (!consent || lawfulPurpose.trim().length < 8) { setError("Consent and a brief lawful purpose are required."); return; }
    setBusy(true); setError("");
    try {
      const idempotencyKey = crypto.randomUUID() + "-" + crypto.randomUUID();
      const created = await callFunction<GatewayResult>("instant-api-gateway", {
        action: "create_order", serviceSlug: selected.slug, input, consent: true,
        authorisedUse: true, lawfulPurpose, idempotencyKey,
      });
      if (!created.orderId || !created.retrievalToken || !created.razorpayOrderId || !created.keyId || !created.amount) throw new Error("The payment order could not be prepared.");
      setOrderRef(created.orderId);
      setActiveOrder({
        orderId: created.orderId,
        retrievalToken: created.retrievalToken,
        razorpayOrderId: created.razorpayOrderId,
      });
      setOrderStatus("payment_pending");
      await loadRazorpay();
      if (!window.Razorpay) throw new Error("Secure payment checkout is unavailable.");
      const checkout = new window.Razorpay({
        key: created.keyId, amount: created.amount, currency: created.currency || "INR",
        name: "BABA'S CYBER CAFE", description: selected.name, order_id: created.razorpayOrderId,
        theme: { color: "#087fba" },
        handler: async (payment: Record<string, string>) => {
          setBusy(true);
          try {
            const verified = await callFunction<GatewayResult>("instant-api-gateway", {
              action: "verify_payment", orderId: created.orderId, retrievalToken: created.retrievalToken,
              razorpayOrderId: payment.razorpay_order_id, razorpayPaymentId: payment.razorpay_payment_id,
              razorpaySignature: payment.razorpay_signature,
            });
            setOrderRef(created.orderId!);
            setActiveOrder({
              orderId: created.orderId!,
              retrievalToken: created.retrievalToken!,
              razorpayOrderId: payment.razorpay_order_id,
              razorpayPaymentId: payment.razorpay_payment_id,
              razorpaySignature: payment.razorpay_signature,
            });
            setOrderStatus(verified.status || "processing");
            if (verified.status === "succeeded") {
              const fetched = await callFunction<GatewayResult>("instant-api-gateway", { action: "retrieve_order", orderId: created.orderId, retrievalToken: created.retrievalToken });
              setResult(fetched.result ?? null);
            } else if (verified.status === "failed") {
              setNotice("Your payment was recorded, but the request could not be started. Support must reconcile the refund. Do not pay again.");
            } else if (verified.status === "fulfillment_unknown") {
              setNotice("Your payment is recorded, but provider completion is unconfirmed. Do not pay again; support will reconcile this order.");
            } else if (verified.status === "refund_pending") {
              setNotice("Your payment is under refund reconciliation. Do not pay again.");
            } else setNotice("Payment was verified. Your request is being checked; keep your order reference.");
          } catch (reason) {
            setError(reason instanceof Error ? reason.message : "Payment verification is pending. Do not pay again.");
            setOrderRef(created.orderId!);
            setActiveOrder({
              orderId: created.orderId!,
              retrievalToken: created.retrievalToken!,
              razorpayOrderId: payment.razorpay_order_id,
              razorpayPaymentId: payment.razorpay_payment_id,
              razorpaySignature: payment.razorpay_signature,
            });
            setOrderStatus("payment_verification_pending");
          }
          finally { setBusy(false); }
        },
        modal: { ondismiss: () => setBusy(false) },
      });
      checkout.open();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Checkout could not be started.");
    } finally { setBusy(false); }
  }

  async function checkOrderStatus() {
    if (!activeOrder) return;
    setBusy(true);
    try {
      const tracked = orderStatus === "payment_verification_pending" &&
        activeOrder.razorpayPaymentId && activeOrder.razorpaySignature
        ? await callFunction<GatewayResult>("instant-api-gateway", {
            action: "verify_payment",
            orderId: activeOrder.orderId,
            retrievalToken: activeOrder.retrievalToken,
            razorpayOrderId: activeOrder.razorpayOrderId,
            razorpayPaymentId: activeOrder.razorpayPaymentId,
            razorpaySignature: activeOrder.razorpaySignature,
          })
        : !orderStatus || orderStatus === "payment_pending" || orderStatus === "payment_verification_pending"
          ? await callFunction<GatewayResult>("instant-api-gateway", {
              action: "reconcile_payment",
              orderId: activeOrder.orderId,
              retrievalToken: activeOrder.retrievalToken,
            })
          : await callFunction<GatewayResult>("instant-api-gateway", {
              action: "retrieve_order",
              orderId: activeOrder.orderId,
              retrievalToken: activeOrder.retrievalToken,
            });
      setOrderStatus(tracked.status || "processing");
      if (tracked.status === "succeeded") {
        const completed = tracked.result !== undefined ? tracked : await callFunction<GatewayResult>("instant-api-gateway", {
          action: "retrieve_order",
          orderId: activeOrder.orderId,
          retrievalToken: activeOrder.retrievalToken,
        });
        setResult(completed.result ?? null);
      }
      else if (tracked.status === "fulfillment_unknown") setNotice("Provider confirmation is pending. Do not pay again; contact support with your order reference.");
      else if (tracked.status === "refund_pending") setNotice("Refund reconciliation is in progress. Do not pay again.");
      else if (tracked.status === "failed") setNotice("Your payment was recorded, but the request could not be started. Support must reconcile the refund. Do not pay again.");
      else if (tracked.status === "refunded") setNotice("Your refund has been confirmed.");
      else setNotice("Your order is still processing. No additional payment is required.");
    } catch {
      setNotice("We could not refresh the order just now. Your payment reference is safe; please try again shortly.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="ia-customer">
      <section className="iac-hero"><div className="iac-shell">
        <div className="iac-brand"><span className="iac-mark"><ShieldCheck size={22}/></span><span>BABA'S CYBER CAFE<small>INSTANT DIGITAL SERVICES</small></span><span className="iac-secure"><BadgeCheck size={14}/> Secure service desk</span></div>
        <div className="iac-hero-copy"><span className="iac-eyebrow">SIMPLE · CLEAR · SECURE</span><h1>Digital services,<br/><em>made simpler.</em></h1><p>Choose a service, review the price and requirements, and follow your request from one place.</p><div className="iac-hero-actions"><a href="#instant-catalogue" className="iac-primary">Explore services <ArrowRight size={16}/></a><Link to="/track" className="iac-secondary">Track an application</Link></div></div>
        <div className="iac-search-wrap"><Search size={19}/><input aria-label="Search Instant API services" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search PAN, vehicle, voter, licence services…"/></div>
      </div></section>
      <section className="iac-shell iac-content" id="instant-catalogue">
        <div className="iac-section-head"><div><span className="iac-eyebrow">SERVICE DIRECTORY</span><h2>Choose your service</h2><p>Prices are displayed before secure checkout. Submit only information you are authorised to use.</p></div><span className="iac-count">{services.length} services</span></div>
        {notice && <div className="iac-notice" role="status"><CircleHelp size={18}/><span>{notice}</span></div>}
        {orderRef && activeOrder && <div className="iac-notice" role="status">
          <span>Existing order: <b>{orderRef}</b> · {orderStatus ? orderStatus.replaceAll("_", " ") : "checking status"} · Do not pay again.</span>
          <button type="button" onClick={() => void checkOrderStatus()} disabled={busy}>Check status</button>
        </div>}
        {loading && <div className="iac-loading" role="status"><LoaderCircle className="iac-spin" size={18}/> Checking secure catalogue…</div>}
        {!loading && visible.length === 0 && <div className="iac-empty"><Search size={24}/><b>No available services</b><span>Provider connections are being verified. No payment will be taken while services are paused.</span></div>}
        <div className="iac-cards">{visible.map(service => { const Icon = iconFor(service.slug); return <article className="iac-card" key={service.slug}>
          <div className="iac-card-top"><span className="iac-icon"><Icon size={22}/></span>{service.is_featured && <span className="iac-featured">POPULAR</span>}</div>
          <h3>{service.name}</h3><p>{service.description}</p><div className="iac-price"><small>Customer price</small><strong>{money(Number(service.customer_price))}</strong></div>
          <div className="iac-card-foot"><span className="iac-status"><CheckCircle2 size={14}/> Available</span><button type="button" onClick={() => openService(service)}>Continue <ArrowRight size={15}/></button></div>
        </article>; })}</div>
        <section className="iac-steps"><div><span className="iac-eyebrow">HOW IT WORKS</span><h2>Five clear steps</h2></div><div className="iac-step-grid">{[{n:"01",t:"Choose a service",d:"Select the service you need."},{n:"02",t:"Enter details",d:"Provide only the required information."},{n:"03",t:"Review and consent",d:"Confirm your authorised use."},{n:"04",t:"Pay securely",d:"Complete Razorpay checkout."},{n:"05",t:"Receive your result",d:"View your result securely for a limited time."}].map(step => <div className="iac-step" key={step.n}><b>{step.n}</b><strong>{step.t}</strong><span>{step.d}</span></div>)}</div></section>
        <section className="iac-privacy"><ShieldCheck size={20}/><div><b>Your information deserves care</b><p>Only submit information you are authorised to use. Never share OTPs, passwords, UPI PINs or payment PINs. This is an independent private service and is not a government website.</p></div></section>
        <div className="iac-bottom-actions"><Link to="/track"><Search size={17}/> Track an existing application</Link><a href="https://wa.me/917006865909?text=Hello%20BABA%27S%20CYBER%20CAFE%2C%20I%20need%20help%20with%20Instant%20Services." target="_blank" rel="noreferrer"><MessageCircle size={17}/> WhatsApp support</a></div>
      </section>
      {selected && <div className="ia-modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setSelected(null); }}>
        <section className="ia-modal" role="dialog" aria-modal="true" aria-labelledby="ia-modal-title">
          <header><div><span className="iac-eyebrow">SECURE SERVICE REQUEST</span><h2 id="ia-modal-title">{selected.name}</h2><p>{money(Number(selected.customer_price))} · Payment through Razorpay</p></div><button type="button" aria-label="Close" onClick={() => setSelected(null)} disabled={busy}><X size={20}/></button></header>
          {error && <div className="ia-alert ia-error" role="alert">{error}</div>}
          {orderRef && <div className="ia-alert ia-success" role="status">
            <span>Order reference: <b>{orderRef}</b> · Status: <b>{orderStatus.replaceAll("_", " ")}</b>. Do not pay again for this order.</span>
            {activeOrder && <button type="button" className="ia-button ia-button-muted" onClick={() => void checkOrderStatus()} disabled={busy}>Check status</button>}
          </div>}
          {result !== null ? <div className="ia-result"><h3>Service result</h3>{pdfBase64 && pdfObjectUrl && <a className="ia-pdf-download" href={pdfObjectUrl} download="BABA-CYBER-CAFE-document.pdf">Download PDF document</a>}{pdfUrl && <a className="ia-pdf-download" href={pdfUrl} target="_blank" rel="noreferrer">Open PDF document</a>}<pre>{JSON.stringify(resultObject ? Object.fromEntries(Object.entries(resultObject).filter(([key]) => !["pdf", "pdf_base64", "customer_document_url"].includes(key) && !/(?:provider.?cost|cost.?deducted|remaining.?balance|wallet|profit|margin|commission|api.?balance|account.?balance|credit.?balance)/i.test(key))) : result, null, 2)}</pre></div> :
          <form onSubmit={checkout}>
            {(fields[selected.slug] || []).map(field => <label className="ia-field" key={field.name}><span>{field.label}</span>{field.type === "select" ? <select required value={input[field.name] || "nonchip"} onChange={event => setInput(current => ({ ...current, [field.name]: event.target.value }))}>{(field.options || []).map(option => <option key={option} value={option}>{option === "nonchip" ? "Non-chip" : "Chip"}</option>)}</select> : <input required={!field.label.includes("optional")} type={field.type || "text"} maxLength={field.maxLength} pattern={field.pattern} autoCapitalize={field.autoCapitalize} autoComplete="off" value={input[field.name] || ""} placeholder={field.placeholder} onChange={event => setInput(current => ({ ...current, [field.name]: event.target.value }))}/>}</label>)}
            <label className="ia-field"><span>Purpose of request</span><textarea required minLength={8} maxLength={300} value={lawfulPurpose} onChange={event => setLawfulPurpose(event.target.value)} placeholder="Briefly explain why you are requesting this record"/></label>
            <label className="ia-consent"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)}/><span>I confirm I am the data subject or have valid authority and consent to submit these details for this service. I understand this is a private service, not a government portal.</span></label>
            <button className="ia-button" type="submit" disabled={busy || !consent}>{busy ? <><LoaderCircle className="iac-spin" size={16}/> Preparing secure checkout…</> : <>Continue to pay {money(Number(selected.customer_price))} <ArrowRight size={16}/></>}</button>
            <p className="ia-small-note">Your submitted details are encrypted before storage and sent to the provider only after verified payment.</p>
          </form>}
        </section>
      </div>}
    </main>
  );
}
