import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, CheckCircle2, ClipboardList, FileText, LogOut, ShieldCheck, UserRound, RefreshCw, Upload } from "lucide-react";
import { categories, type ApplicationStatus } from "../data";
import { callFunction, isSupabaseConfigured, supabase } from "../lib/supabase";
import "./CustomerPortalPage.css";

type CustomerApplication = {
  id: string;
  trackingId: string;
  fullName: string;
  mobile: string;
  email: string;
  category: string;
  service: string;
  status: ApplicationStatus;
  submittedAt: string;
  history: { status: ApplicationStatus; created_at: string }[];
  remarks: { body: string; created_at: string }[];
  documents: { name: string; url: string; expiresAt: string }[];
  uploads: { name: string; submittedAt: string; reviewStatus: string }[];
};
type DashboardData = {
  profile: { fullName: string; mobile: string; email: string };
  applications: CustomerApplication[];
};
type ServiceOption = { name: string; category_slug: string; required_documents: string[] };

const statusTone = (status: string) =>
  status === "Completed" || status === "Approved" ? "is-success" :
  status === "Rejected" ? "is-danger" :
  status === "Documents Required" ? "is-warning" : "is-progress";

function CustomerDocumentUpload({ applicationId, onUploaded }: { applicationId: string; onUploaded: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    if (!supabase || !file) return;
    if (!["application/pdf", "image/jpeg", "image/png"].includes(file.type) || file.size > 10 * 1024 * 1024 || file.size < 8) {
      setError("Choose a valid PDF, JPG or PNG file up to 10 MB.");
      return;
    }
    setBusy(true); setError(""); setMessage("");
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) throw new Error("Your session expired. Sign in again.");
      const body = new FormData();
      body.append("applicationId", applicationId);
      body.append("file", file);
      const { data, error: uploadError } = await supabase.functions.invoke<{ success: boolean; error?: string; document?: { name: string } }>("customer-upload-document", {
        body,
        headers: { Authorization: `Bearer ${sessionData.session.access_token}` },
      });
      if (uploadError) throw uploadError;
      if (!data?.success) throw new Error(data?.error || "Document upload could not be completed.");
      setMessage(`${data.document?.name ?? file.name} uploaded securely. It is awaiting owner review.`);
      setFile(null);
      const input = formElement.querySelector<HTMLInputElement>('input[type="file"]');
      if (input) input.value = "";
      onUploaded();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Document upload failed. Please try again.");
    } finally { setBusy(false); }
  }

  return (
    <div className="customer-upload-area">
      <form className="customer-upload-form" onSubmit={submit}>
        <label className="field"><span>Upload supporting document (PDF, JPG or PNG · max 10 MB)</span><input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={(event) => setFile(event.target.files?.[0] ?? null)} required/></label>
        <button className="button button-outline" type="submit" disabled={!file || busy}>{busy ? "Uploading securely…" : "Upload document"} <Upload size={15}/></button>
      </form>
      <p className="customer-upload-note">Files are stored privately and are visible to the owner for review. They are not shared as customer-download links until approved.</p>
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      {message && <p className="notice notice-success" role="status">{message}</p>}
    </div>
  );
}

export default function CustomerPortalPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const path = location.pathname;
  const mode = path === "/customer/register" ? "register" : path === "/customer/apply" ? "apply" : "login";
  const [user, setUser] = useState<{ id: string; email: string } | null>(null);
  const [authReady, setAuthReady] = useState(!isSupabaseConfigured);
  const [fullName, setFullName] = useState("");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [services, setServices] = useState<ServiceOption[]>([]);
  const [category, setCategory] = useState("");
  const [service, setService] = useState("");
  const [description, setDescription] = useState("");
  const [consent, setConsent] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (!supabase) return;
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ? { id: session.user.id, email: session.user.email ?? "" } : null);
      setAuthReady(true);
    });
    void supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ? { id: data.session.user.id, email: data.session.user.email ?? "" } : null);
      setAuthReady(true);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    void supabase.from("services").select("name, category_slug, required_documents").eq("is_active", true).order("name")
      .then(({ data, error: queryError }) => {
        if (!active) return;
        if (queryError) { setError("The service catalogue is temporarily unavailable."); return; }
        setServices((data ?? []) as ServiceOption[]);
      });
    return () => { active = false; };
  }, []);

  const loadDashboard = useCallback(async () => {
    if (!supabase || !user) return;
    setError("");
    try {
      const { data } = await supabase.auth.getSession();
      setBusy(true);
      if (!data.session) throw new Error("Your session expired. Please sign in again.");
      const result = await callFunction<DashboardData>("customer-dashboard", {}, data.session.access_token);
      setDashboard(result);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Your applications could not be loaded.");
    } finally {
      setBusy(false);
    }
  }, [user]);

  useEffect(() => {
    queueMicrotask(() => { void loadDashboard(); });
  }, [loadDashboard, refreshKey]);

  const categoriesWithServices = useMemo(() => categories.filter((item) => services.some((entry) => entry.category_slug === item.slug)), [services]);
  const serviceOptions = useMemo(() => services.filter((item) => item.category_slug === category), [services, category]);

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) { setError("Secure customer accounts are not configured. Please contact the cafe."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      if (mode === "register") {
        if (password.length < 12) throw new Error("Use a password with at least 12 characters.");
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim().toLowerCase(),
          password,
          options: { data: { full_name: fullName.trim(), mobile: mobile.trim() } },
        });
        if (signUpError) throw signUpError;
        if (data.user && data.session) {
          setUser({ id: data.user.id, email: data.user.email ?? email.trim() });
          setNotice("Your customer account is ready. You can now submit and track applications.");
          navigate("/customer/dashboard", { replace: true });
        } else {
          setNotice("Registration received. Check your email for the sign-in confirmation before continuing.");
        }
      } else {
        const { data, error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
        if (signInError) throw signInError;
        if (data.user) navigate("/customer/dashboard", { replace: true });
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "We could not complete sign-in.");
    } finally { setBusy(false); }
  }

  async function submitApplication(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !user) { navigate("/customer/login"); return; }
    if (!consent) { setError("Please confirm the privacy consent before submitting."); return; }
    const selected = serviceOptions.find((item) => item.name === service);
    if (!selected) { setError("Choose an active service from the selected department."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw new Error("Your session expired. Sign in again.");
      const result = await callFunction<{ trackingId: string }>("create-application", {
        fullName: dashboard?.profile.fullName || fullName,
        mobile: dashboard?.profile.mobile || mobile,
        email: user.email,
        category,
        service,
        description: description.trim(),
        requiredDocuments: selected.required_documents.join(", "),
        consent: true,
      }, data.session.access_token);
      setNotice(`Application submitted successfully. Your tracking reference is ${result.trackingId}.`);
      setDescription(""); setConsent(false);
      navigate("/customer/dashboard", { replace: true });
      setRefreshKey((value) => value + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Your application could not be submitted.");
    } finally { setBusy(false); }
  }

  async function signOut() {
    await supabase?.auth.signOut();
    setDashboard(null);
    navigate("/customer/login", { replace: true });
  }

  if (!isSupabaseConfigured) return <main className="content-page customer-portal"><div className="customer-panel"><h1>Customer portal unavailable</h1><p>Secure account services are not configured right now. Please contact support@babacybercafe.in.</p></div></main>;
  if (!authReady) return <main className="content-page customer-portal"><p role="status">Checking secure sign-in…</p></main>;

  if (!user || (mode === "login" && path === "/customer/login")) {
    return (
      <main className="content-page customer-portal">
        <section className="customer-auth-card">
          <div className="customer-auth-brand"><span><ShieldCheck size={24}/></span><div><b>BABA'S CYBER CAFE</b><small>SECURE CUSTOMER ACCOUNT</small></div></div>
          <span className="eyebrow">{mode === "register" ? "CREATE YOUR ACCOUNT" : "CUSTOMER SIGN IN"}</span>
          <h1>{mode === "register" ? "Create your customer account." : "Welcome back."}</h1>
          <p>Access your applications, status updates and customer-visible documents in one secure place.</p>
          <form className="customer-form" onSubmit={submitAuth}>
            {mode === "register" && <>
              <label className="field"><span>Full name</span><input value={fullName} onChange={(e) => setFullName(e.target.value)} required minLength={2} maxLength={120} autoComplete="name"/></label>
              <label className="field"><span>Mobile number</span><input value={mobile} onChange={(e) => setMobile(e.target.value)} required minLength={10} maxLength={16} inputMode="tel" autoComplete="tel"/></label>
            </>}
            <label className="field"><span>Email address</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} autoComplete="email"/></label>
            <label className="field"><span>Password</span><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={mode === "register" ? 12 : 1} autoComplete={mode === "register" ? "new-password" : "current-password"}/></label>
            {error && <div className="notice notice-error" role="alert">{error}</div>}
            {notice && <div className="notice notice-success" role="status">{notice}</div>}
            <button className="button button-dark" type="submit" disabled={busy}>{busy ? "Please wait…" : mode === "register" ? "Create account" : "Sign in"} <ArrowRight size={16}/></button>
          </form>
          <div className="customer-auth-switch">{mode === "register" ? <>Already registered? <Link to="/customer/login">Sign in</Link></> : <>New customer? <Link to="/customer/register">Create an account</Link></>}</div>
          <p className="customer-safety"><ShieldCheck size={15}/> Never share your password, PIN or OTP with anyone.</p>
        </section>
      </main>
    );
  }

  if (mode === "apply") {
    return (
      <main className="content-page customer-portal">
        <div className="customer-page-head"><div><span className="eyebrow">SECURE APPLICATION FORM</span><h1>Apply for a service.</h1><p>Choose a department and service. Your new reference will appear in your customer dashboard.</p></div><Link className="button button-outline" to="/customer/dashboard">Back to dashboard</Link></div>
        <form className="customer-application-form" onSubmit={submitApplication}>
          <div className="customer-form-grid">
            <label className="field"><span>Customer name</span><input value={dashboard?.profile.fullName ?? fullName} readOnly required/></label>
            <label className="field"><span>Registered email</span><input value={user.email} readOnly/></label>
            <label className="field"><span>Department</span><select value={category} onChange={(e) => {setCategory(e.target.value);setService("");}} required><option value="">Choose department</option>{categoriesWithServices.map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}</select></label>
            <label className="field"><span>Service</span><select value={service} onChange={(e) => setService(e.target.value)} required><option value="">Choose service</option>{serviceOptions.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}</select></label>
            <label className="field field-wide"><span>Describe the assistance required</span><textarea value={description} onChange={(e) => setDescription(e.target.value)} minLength={10} maxLength={2000} rows={5} required placeholder="Briefly explain what you need help with. Do not include OTPs, passwords or bank PINs."/></label>
          </div>
          {serviceOptions.find((item) => item.name === service)?.required_documents?.length ? <div className="customer-doc-guidance"><b>Documents commonly listed for this service</b><p>{serviceOptions.find((item) => item.name === service)?.required_documents.join(" · ")}</p><small>Confirm current requirements with the responsible authority. Do not upload sensitive documents until the secure upload step is available.</small></div> : null}
          <label className="customer-consent"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} required/><span>I consent to BABA'S CYBER CAFE processing these details to respond to this application enquiry. I understand this is an independent assistance service.</span></label>
          {error && <div className="notice notice-error" role="alert">{error}</div>}
          <button className="button button-dark" disabled={busy || !service}>{busy ? "Submitting…" : "Submit application"} <ArrowRight size={16}/></button>
        </form>
      </main>
    );
  }

  return (
    <main className="content-page customer-portal">
      <div className="customer-page-head">
        <div><span className="eyebrow">CUSTOMER ACCOUNT · PRIVATE DASHBOARD</span><h1>Your applications, in one place.</h1><p>Signed in as {user.email}. Review application status and the latest customer-visible updates.</p></div>
        <button className="button button-outline" type="button" onClick={signOut}><LogOut size={16}/> Sign out</button>
      </div>
      {error && <div className="notice notice-error" role="alert">{error}</div>}
      {notice && <div className="notice notice-success" role="status">{notice}</div>}
      <section className="customer-summary-grid">
        <article><span><ClipboardList size={18}/></span><small>Total applications</small><strong>{dashboard?.applications.length ?? "—"}</strong></article>
        <article><span><RefreshCw size={18}/></span><small>In progress</small><strong>{dashboard?.applications.filter((item) => !["Completed","Approved","Rejected"].includes(item.status)).length ?? "—"}</strong></article>
        <article><span><CheckCircle2 size={18}/></span><small>Completed</small><strong>{dashboard?.applications.filter((item) => ["Completed","Approved"].includes(item.status)).length ?? "—"}</strong></article>
      </section>
      <div className="customer-dashboard-actions"><Link className="button button-dark" to="/customer/apply">Apply for a service <ArrowRight size={16}/></Link><button className="button button-outline" type="button" onClick={() => setRefreshKey((v) => v + 1)} disabled={busy}><RefreshCw size={15}/> Refresh</button></div>
      {busy && !dashboard ? <p role="status">Loading your applications…</p> : dashboard?.applications.length ? (
        <section className="customer-application-list" aria-label="Your applications">
          {dashboard.applications.map((item) => (
            <article className="customer-application-card" key={item.trackingId}>
              <div className="customer-application-top"><div><span className="eyebrow">{item.trackingId}</span><h2>{item.service}</h2><p>{categories.find((entry) => entry.slug === item.category)?.name ?? item.category} · {new Date(item.submittedAt).toLocaleDateString("en-IN")}</p></div><span className={`customer-status ${statusTone(item.status)}`}>{item.status}</span></div>
              {item.remarks.length > 0 && <div className="customer-update"><b>Latest update</b><p>{item.remarks[0].body}</p></div>}
              {item.history.length > 0 && <div className="customer-history"><b>Progress</b><ol>{item.history.map((event, index) => <li key={`${event.status}-${event.created_at}`} className={index === item.history.length - 1 ? "is-current" : ""}><span>{event.status}</span><small>{new Date(event.created_at).toLocaleDateString("en-IN")}</small></li>)}</ol></div>}
              {item.documents.length > 0 && <div className="customer-documents"><b>Available documents</b>{item.documents.map((doc) => <a href={doc.url} key={doc.url} target="_blank" rel="noreferrer"><FileText size={15}/>{doc.name}</a>)}</div>}
              {item.uploads.length > 0 && <div className="customer-upload-history"><b>Your uploaded documents</b>{item.uploads.map((upload) => <div key={`${upload.name}-${upload.submittedAt}`}><FileText size={14}/><span>{upload.name}</span><small>{upload.reviewStatus} · {new Date(upload.submittedAt).toLocaleDateString("en-IN")}</small></div>)}</div>}
              {!["Approved", "Completed", "Rejected"].includes(item.status) && <CustomerDocumentUpload applicationId={item.id} onUploaded={() => setRefreshKey((value) => value + 1)} />}
              <div className="customer-application-foot"><span>Current status: <b>{item.status}</b></span><Link to="/track" state={{trackingId:item.trackingId}}>Open detailed tracking <ArrowRight size={14}/></Link></div>
            </article>
          ))}
        </section>
      ) : <section className="customer-empty"><UserRound size={28}/><h2>No linked applications yet.</h2><p>Applications submitted while signed in will appear here. Existing anonymous references can still be checked on the tracking page.</p><Link className="button button-dark" to="/customer/apply">Start your first application <ArrowRight size={15}/></Link></section>}
    </main>
  );
}
