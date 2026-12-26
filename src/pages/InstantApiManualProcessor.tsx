import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Play, ShieldCheck, Download } from "lucide-react";
import { supabase } from "../lib/supabase";

type Service = { slug: string; name: string; provider_name: string | null; is_enabled: boolean; authorization_verified: boolean };
type Field = { key: string; label: string; placeholder: string; type?: string; options?: { value: string; label: string }[] };
const SCHEMAS: Record<string, Field[]> = {
  "vahan-to-mobile": [{ key: "vrn", label: "Vehicle registration number", placeholder: "JK01AB1234" }],
  "voter-mobile-link": [{ key: "epic_no", label: "Voter ID / EPIC number", placeholder: "ABC1234567" }, { key: "mobile_no", label: "Mobile number", placeholder: "10-digit mobile", type: "tel" }],
  "aadhaar-to-pan": [{ key: "aadhaar_number", label: "Aadhaar number", placeholder: "12-digit Aadhaar", type: "password" }],
  "pan-details": [{ key: "pan", label: "PAN number", placeholder: "ABCDE1234F" }],
  "learner-licence-pdf": [{ key: "idNumber", label: "LL application / ID number", placeholder: "Enter application reference" }],
  "driving-licence-hd-pdf": [{ key: "dl", label: "Driving licence number", placeholder: "Enter DL number" }, { key: "dob", label: "Date of birth (DD-MM-YYYY)", placeholder: "DD-MM-YYYY" }],
  "vehicle-rc-pdf": [{ key: "vehicle_number", label: "Vehicle registration number", placeholder: "JK01AB1234" }, { key: "type", label: "RC card type", placeholder: "", options: [{ value: "nonchip", label: "Non-chip" }, { value: "chip", label: "Chip" }] }],
};
function safeResult(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(safeResult);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value as Record<string, unknown>)
    .filter(([key]) => !/pdf_base64|cost_deducted|provider_cost|wallet|balance/i.test(key))
    .map(([key, item]) => [key, safeResult(item)]));
}
export default function InstantApiManualProcessor() {
  const [services, setServices] = useState<Service[]>([]);
  const [slug, setSlug] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [purpose, setPurpose] = useState("");
  const [consent, setConsent] = useState(false);
  const [authorised, setAuthorised] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [pdf, setPdf] = useState("");
  const fields = useMemo(() => SCHEMAS[slug] ?? [], [slug]);
  const selected = services.find(item => item.slug === slug);

  useEffect(() => {
    let active = true;
    if (!supabase) return;
    void supabase.from("instant_api_services").select("slug,name,provider_name,is_enabled,authorization_verified")
      .eq("is_archived", false).order("sort_order").then(({ data, error: queryError }) => {
        if (!active) return;
        if (queryError) { setError(queryError.message); return; }
        const rows = (data ?? []) as Service[];
        setServices(rows);
        setSlug(rows[0]?.slug ?? "");
      });
    return () => { active = false; };
  }, []);

  function choose(next: string) {
    setSlug(next); setValues({}); setResult(null); setPdf(""); setError(""); setNotice("");
  }
  async function execute() {
    if (!supabase || busy || !selected) return;
    if (!selected.authorization_verified) { setError("Provider authorisation is not verified. Execution is blocked."); return; }
    if (!fields.length) { setError("No approved input form exists for this service."); return; }
    if (fields.some(field => !values[field.key]?.trim())) { setError("Complete every required service parameter."); return; }
    if (!consent || !authorised || purpose.trim().length < 8) { setError("Confirm consent, authorised use and provide a lawful purpose."); return; }
    const ok = window.confirm("LIVE PROVIDER EXECUTION: This sends the supplied details to the approved provider. The provider may deduct a fee even if the result fails or is pending. This does not create a customer order or collect payment. Continue?");
    if (!ok) return;
    setBusy(true); setError(""); setNotice(""); setResult(null); setPdf("");
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("instant-api-gateway", {
        body: { action: "admin_execute", serviceSlug: slug, input: values, consent, authorisedUse: authorised, lawfulPurpose: purpose.trim(), confirmBillable: true },
      });
      if (invokeError) {
        let message = invokeError.message || "Live execution was rejected.";
        const response = (invokeError as typeof invokeError & { context?: Response }).context;
        if (response) { try { const body = await response.clone().json(); if (typeof body.error === "string") message = body.error; } catch { message = invokeError.message || message; } }
        throw new Error(message);
      }
      if (!data) throw new Error("The provider gateway returned no result.");
      if (data.status === "unknown") { setNotice(String(data.message || "Execution outcome is uncertain. Do not retry until provider logs are checked.")); return; }
      setResult(data as Record<string, unknown>);
      const raw = (data.result as Record<string, unknown> | undefined)?.pdf_base64;
      if (typeof raw === "string" && raw.length > 0) setPdf(raw);
      setNotice(String(data.message || "Provider response received."));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Live execution failed.");
    } finally { setBusy(false); }
  }
  function downloadPdf() {
    if (!pdf) return;
    try {
      const bytes = Uint8Array.from(atob(pdf), char => char.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = slug + "-result.pdf"; anchor.click();
      URL.revokeObjectURL(url);
    } catch { setError("The returned PDF could not be prepared for download."); }
  }

  return <section className="ia-ops-section ia-manual-processor" id="ia-manual-processor">
    <div className="ia-ops-title"><Play/><div><h3>Manual API Processor</h3><p>Run a selected provider service directly from the owner console. No customer checkout or Razorpay order is created.</p></div></div>
    <div className="ia-manual-warning"><AlertTriangle size={17}/><span>LIVE / BILLABLE: Provider charges may apply to successful, failed or pending requests. Use only with the data subject's consent and a lawful, authorised purpose. Do not test with another person's identifiers without permission.</span></div>
    <div className="ia-manual-grid">
      <label>Service<select value={slug} onChange={event => choose(event.target.value)}>{services.map(item => <option key={item.slug} value={item.slug}>{item.name}{item.authorization_verified ? "" : " — not authorised"}</option>)}</select></label>
      <div className="ia-manual-provider"><span>Provider</span><b>{selected?.provider_name || "Not configured"}</b><span>Authorisation</span><b>{selected?.authorization_verified ? "Verified" : "Not verified"}</b><span>Customer status</span><b>{selected?.is_enabled ? "Enabled" : "Disabled (admin test may still be possible)"}</b></div>
    </div>
    {!fields.length && <p className="ia-manual-note">No approved parameter schema is available for this service. Live execution is disabled for it.</p>}
    <div className="ia-manual-grid">{fields.map(field => <label key={field.key}>{field.label}{field.options
      ? <select value={values[field.key] ?? field.options[0].value} onChange={event => setValues(current => ({ ...current, [field.key]: event.target.value }))}>{field.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
      : <input type={field.type || "text"} autoComplete="off" value={values[field.key] ?? ""} placeholder={field.placeholder} onChange={event => setValues(current => ({ ...current, [field.key]: event.target.value }))}/>}</label>)}</div>
    <label className="ia-manual-purpose">Lawful purpose / authority for this request<textarea rows={2} maxLength={300} value={purpose} onChange={event => setPurpose(event.target.value)} placeholder="Explain why this record is being accessed and your authority to request it."/></label>
    <div className="ia-manual-consent">
      <label><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)}/> I confirm the data subject has consented to this lookup or document retrieval.</label>
      <label><input type="checkbox" checked={authorised} onChange={event => setAuthorised(event.target.checked)}/> I confirm I am authorised to request this record and will use it only for the stated lawful purpose.</label>
    </div>
    {error && <div className="ia-alert ia-error" role="alert">{error}</div>}
    {notice && <div className="ia-alert ia-success" role="status">{notice}</div>}
    <button className="ia-button" type="button" onClick={() => void execute()} disabled={busy || !fields.length || !selected?.authorization_verified}><ShieldCheck size={15}/>{busy ? "Executing live request…" : "Execute live API request"}</button>
    {result && <div className="ia-manual-result"><div><b>Execution response</b>{pdf && <button className="ia-ops-link" type="button" onClick={downloadPdf}><Download size={13}/> Download PDF</button>}</div><pre>{JSON.stringify(safeResult(result), null, 2)}</pre><small>Provider cost reported: {result.providerCostReported == null ? "Not supplied" : "₹" + String(result.providerCostReported)}</small></div>}
  </section>;
}
