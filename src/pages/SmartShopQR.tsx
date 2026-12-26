import SmartShopQRControlCentre from "./SmartShopQRControlCentre";
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft, ArrowUpRight, Check, Copy, Download,
  ExternalLink, Facebook, Instagram, LoaderCircle, LogIn, LogOut, MapPin,
  MessageCircle, Phone, QrCode, Save, ShieldCheck, Store, Upload,
} from "lucide-react";
import { clearPasswordRecoveryPending, hasPendingPasswordRecovery, supabase } from "../lib/supabase";
import SmartShopPlans from "../components/SmartShopPlans";
import "../smart-qr.css";
import "../smart-shop-qr-extra.css";

type Shop = {
  id: string; owner_id: string; shop_name: string; slug: string; owner_name: string;
  phone: string; email: string | null; category: string; description: string;
  address: string; logo_path: string | null; facebook_url: string | null;
  instagram_url: string | null; whatsapp_number: string | null; upi_id: string | null; google_reviews_url: string | null;
  plan_code: string; plan_expires_at?: string | null; service_addon_expires_at?: string | null; status: string; is_published: boolean; public_display_consent: boolean;
};

type PublicShopProfile = Pick<Shop, "shop_name" | "slug" | "owner_name" | "phone" | "email" | "category" | "description" | "address" | "logo_path" | "facebook_url" | "instagram_url" | "whatsapp_number" | "upi_id" | "google_reviews_url">;

type ShopForm = {
  shop_name: string; owner_name: string; phone: string; email: string;
  category: string; description: string; address: string; facebook_url: string;
  instagram_url: string; whatsapp_number: string; upi_id: string; google_reviews_url: string;
};

type RegistrationDraft = ShopForm & { public_display_consent: boolean };

const emptyForm: ShopForm = {
  shop_name: "", owner_name: "", phone: "", email: "", category: "Grocery",
  description: "", address: "", facebook_url: "", instagram_url: "",
  whatsapp_number: "", upi_id: "", google_reviews_url: "",
};
const categories = ["Grocery", "Medical", "Clothing", "Electronics", "Restaurant", "Handloom", "Salon", "Other"];
const origin = (import.meta.env.VITE_PUBLIC_SITE_URL || window.location.origin).replace(/\/$/, "");
const isPreviewHost = window.location.hostname.endsWith(".pages.dev");
const shopUrl = (slug: string) => `${origin}/shop/${encodeURIComponent(slug)}`;
const qrTargetUrl = (slug: string) => `${shopUrl(slug)}?src=qr`;
const qrUrl = (slug: string) => `https://api.qrserver.com/v1/create-qr-code/?size=900x900&ecc=H&qzone=4&format=png&data=${encodeURIComponent(qrTargetUrl(slug))}`;
const svgQrUrl = (slug: string) => `https://api.qrserver.com/v1/create-qr-code/?size=900x900&ecc=H&qzone=4&format=svg&data=${encodeURIComponent(qrTargetUrl(slug))}`;

function cleanPhone(value: string) { return value.replace(/[^0-9]/g, ""); }
function validGoogleReviewsUrl(value: string) {
  if (!value.trim()) return true;
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:")
      && ["g.page", "maps.app.goo.gl", "google.com", "www.google.com", "search.google.com"].includes(url.hostname.toLowerCase());
  } catch { return false; }
}
function validHttpUrl(value: string) {
  if (!value.trim()) return true;
  try { const url = new URL(value); return url.protocol === "https:" || url.protocol === "http:"; }
  catch { return false; }
}
async function hasValidImageSignature(file: File) {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const isPng = bytes.length >= 8 && [137,80,78,71,13,10,26,10].every((value,index)=>bytes[index]===value);
  const isJpeg = bytes.length >= 3 && bytes[0]===255 && bytes[1]===216 && bytes[2]===255;
  const isWebp = bytes.length >= 12
    && String.fromCharCode(...bytes.slice(0,4))==="RIFF"
    && String.fromCharCode(...bytes.slice(8,12))==="WEBP";
  return (file.type==="image/png" && isPng)
    || (file.type==="image/jpeg" && isJpeg)
    || (file.type==="image/webp" && isWebp);
}
function logoUrl(path: string | null) {
  if (!supabase || !path) return "";
  return supabase.storage.from("shop-logos").getPublicUrl(path).data.publicUrl;
}
function useShopSession() {
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(supabase) && !isPreviewHost);
  useEffect(() => {
    if (isPreviewHost || !supabase) return;
    let live = true;
    void supabase.auth.getUser().then(({ data, error }) => {
      if (!live) return;
      setUserId(error ? null : data.user?.id ?? null);
      setLoading(false);
    }).catch(() => {
      if (live) { setUserId(null); setLoading(false); }
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (live) setUserId(session?.user.id ?? null);
    });
    return () => { live = false; listener.subscription.unsubscribe(); };
  }, []);
  return { userId, loading };
}

function Shell({ children }: { children: ReactNode }) {
  return <main className="smartqr-shell"><div className="smartqr-header">
    <Link className="smartqr-brand" to="/"><span className="smartqr-brand-mark"><QrCode size={22}/></span>
      <span><b>BABA'S SMART SHOP QR</b><small>YOUR TRUST, OUR SERVICE.</small></span></Link>
    <Link className="smartqr-back" to="/"><ArrowLeft size={15}/> Main portal</Link>
  </div><div className="smartqr-shell-content">{children}</div>
  <footer className="smartqr-footer">BABA'S SMART SHOP QR · Powered by BABA'S CYBER CAFE · Srinagar, J&amp;K</footer></main>;
}

function AuthPanel({ onDone, draft, initialMode = "register" }: { onDone: () => void; draft?: RegistrationDraft; initialMode?: "register" | "login" }) {
  const [mode, setMode] = useState<"register" | "login" | "recovery" | "resend" | "verify">(initialMode);
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return setNotice("Secure account service is not configured. Please contact support.");
    setBusy(true);
    setNotice("");
    try {
      if (mode === "recovery") {
        const normalizedEmail = email.trim().toLowerCase();
        const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
          redirectTo: origin + "/smart-shop-qr",
        });
        if (error) throw error;
        setNotice("If an account exists for this email, a password-reset link has been sent. Check your inbox and spam folder.");
      } else if (mode === "resend") {
        const normalizedEmail = email.trim().toLowerCase();
        const { error } = await supabase.auth.resend({
          type: "signup",
          email: normalizedEmail,
          options: { emailRedirectTo: origin + "/smart-shop-qr" },
        });
        if (error) throw error;
        setNotice("A fresh verification link has been sent. Open the newest email link to finish account setup.");
      } else if (mode === "register") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim().toLowerCase(),
          password,
          options: {
            data: { ...(draft ? { smart_shop_registration_draft: draft } : {}) },
            emailRedirectTo: origin + "/smart-shop-qr",
          },
        });
        if (error) throw error;
        if (!data.session && data.user?.identities?.length === 0) {
          setMode("login");
          setUsername(email.trim().toLowerCase());
          throw new Error("An account already exists for this email. Sign in with your email and password instead of registering again.");
        }
        setUsername("");
        setPassword("");
        if (data.session) {
          setNotice("Account created. Your secure shop workspace is opening.");
        } else {
          setMode("verify");
          setNotice("We sent an email verification message. After confirming it, you will choose your username and finish shop setup.");
        }
      } else {
        const normalizedUsername = username.trim().toLowerCase();
        if (normalizedUsername.includes("@")) {
          const { error } = await supabase.auth.signInWithPassword({ email: normalizedUsername, password });
          if (error) throw error;
        } else {
          const { data, error } = await supabase.functions.invoke("smart-shop-auth", {
            body: { action: "login", username: normalizedUsername, password },
          });
          if (error) throw error;
          if (!data?.session?.access_token || !data?.session?.refresh_token) throw new Error("Sign-in could not be completed. Please try again.");
          const { error: sessionError } = await supabase.auth.setSession({ access_token: data.session.access_token, refresh_token: data.session.refresh_token });
          if (sessionError) throw sessionError;
        }
        onDone();
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to complete account request.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="smartqr-auth-wrap"><section className="smartqr-form-card">
    <span className="smartqr-eyebrow">SHOP OWNER ACCOUNT</span>
    <h1>{mode === "register" ? "Create your shop account" : mode === "recovery" ? "Reset your password" : mode === "resend" ? "Resend verification email" : mode === "verify" ? "Verify your email" : "Welcome back"}</h1>
    <p>{mode === "recovery"
      ? "Enter your registered email. We will send a secure password-reset link."
      : mode === "resend"
        ? "Enter the email address used during registration. We will send a fresh confirmation link."
        : mode === "verify"
          ? "Confirm the email address you used during registration. This protects your account and username."
          : "Create your account with email and password. After email verification, you will choose your username."}</p>
    <form className="smartqr-form" onSubmit={submit}>
      {(mode === "register" || mode === "recovery" || mode === "resend") && <label>Email address<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/></label>}
      {mode === "login" && <label>Username or email
        <input type="text" autoComplete="username" minLength={3} maxLength={254} required value={username} onChange={e=>setUsername(e.target.value.toLowerCase())} placeholder="username or you@example.com"/>
      </label>}
      {mode !== "recovery" && mode !== "resend" && mode !== "verify" && <label>Password<input type="password" autoComplete={mode === "register" ? "new-password" : "current-password"} minLength={8} maxLength={256} required value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 8 characters"/></label>}
      {notice && <div className="smartqr-notice" role="status">{notice}</div>}
      {mode !== "verify" && <button className="smartqr-primary" disabled={busy || !supabase}>
        {busy ? <LoaderCircle className="spin" size={17}/> : <LogIn size={17}/>}
        {mode === "register" ? "Register my account" : mode === "recovery" ? "Send reset link" : mode === "resend" ? "Resend verification email" : "Sign in"}
      </button>}
    </form>
    <div className="smartqr-auth-links">
      {mode === "login" && <>
        <button type="button" className="smartqr-text-link" onClick={()=>{setMode("recovery");setNotice("");setEmail("");}}>Forgot password?</button>
        <button type="button" className="smartqr-text-link" onClick={()=>{setMode("resend");setNotice("");setEmail("");setPassword("");}}>Resend verification email</button>
      </>}
      {mode !== "verify" && mode !== "resend" && <button type="button" className="smartqr-text-link" onClick={()=>{setMode(mode === "register" ? "login" : "register");setNotice("");setPassword("");}}>
        {mode === "register" ? "Already registered? Sign in" : "Create a new account"}
      </button>}
      {(mode === "verify" || mode === "resend") && <button type="button" className="smartqr-text-link" onClick={()=>{setMode("login");setNotice("Sign in after confirming your email. If the link expired, use Resend verification email.");setPassword("");}}>Back to sign in</button>}
      {mode === "verify" && <button type="button" className="smartqr-text-link" disabled={busy} onClick={()=>{setMode("resend");setNotice("");}}>Resend verification email</button>}
    </div>
    <p className="smartqr-privacy-note">Your password is securely processed by Supabase Auth. It is never included in welcome emails or stored in the Smart Shop profile database.</p>
  </section></div>;
}



async function getSmartShopFunctionErrorMessage(error: unknown, fallback: string) {
  if (error && typeof error === "object" && "context" in error) {
    const context = (error as { context?: unknown }).context;
    if (context instanceof Response) {
      try {
        const payload = await context.clone().json() as { error?: unknown };
        if (typeof payload.error === "string" && payload.error.trim()) return payload.error;
      } catch {
        // Fall through to the SDK message when the response is not JSON.
      }
    }
  }
  if (error instanceof Error && error.message && !/edge function returned a non-2xx status code/i.test(error.message)) {
    return error.message;
  }
  return fallback;
}

function UsernameSetupPanel({ onSaved }: { onSaved: () => void }) {
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    const normalized = username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,24}$/.test(normalized)) return setNotice("Use 3–24 lowercase letters, numbers or underscores.");
    setBusy(true); setNotice("");
    try {
      const { data, error } = await supabase.functions.invoke("smart-shop-auth", {
        body: { action: "claim_username", username: normalized },
      });
      if (error) throw error;
      if (!data?.registered) throw new Error("Username setup could not be completed. Please try again.");
      setNotice(data.welcomeEmailSent ? "Username saved. Your secure welcome email has been sent." : "Username saved. Continue to shop setup; your welcome email will arrive after registration is completed.");
      onSaved();
    } catch (error) {
      setNotice(await getSmartShopFunctionErrorMessage(
        error,
        "Could not save your username. If the username is already in use, choose another and retry."
      ));
    } finally { setBusy(false); }
  }
  return <div className="smartqr-auth-wrap"><section className="smartqr-form-card">
    <span className="smartqr-eyebrow">ACCOUNT SETUP</span><h1>Choose your username</h1>
    <p>Your email account is verified. Create the unique username you will use to sign in to Smart Shop QR.</p>
    <form className="smartqr-form" onSubmit={submit}>
      <label>Username<input required minLength={3} maxLength={24} pattern="[A-Za-z0-9_]{3,24}" autoComplete="username" value={username} onChange={e=>setUsername(e.target.value.toLowerCase())} placeholder="e.g. myshop_01"/></label>
      {notice && <div className="smartqr-notice" role="status">{notice}</div>}
      <button className="smartqr-primary" disabled={busy}>{busy ? <LoaderCircle className="spin" size={17}/> : <ShieldCheck size={17}/>} Save username and continue</button>
    </form>
  </section></div>;
}

function RegistrationStart({ onContinue, onSignIn }: { onContinue: (draft: RegistrationDraft) => void; onSignIn: () => void }) {
  const [form, setForm] = useState<ShopForm>(emptyForm);
  const [consent, setConsent] = useState(false);
  const [review, setReview] = useState(false);
  const [notice, setNotice] = useState("");
  const set = (key: keyof ShopForm, value: string) => setForm(old => ({ ...old, [key]: value }));

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!consent) return setNotice("Please confirm that you are authorised to register this shop.");
    if (!/^\+?[0-9]{10,15}$/.test(form.phone.replace(/[\s()-]/g, ""))) return setNotice("Enter a valid business phone number.");
    if (form.whatsapp_number && !/^[0-9]{10,15}$/.test(cleanPhone(form.whatsapp_number))) return setNotice("WhatsApp number must contain 10–15 digits.");
    if (!validHttpUrl(form.facebook_url) || !validHttpUrl(form.instagram_url) || !validGoogleReviewsUrl(form.google_reviews_url)) return setNotice("Social and Google Reviews links must be valid http or https URLs.");
    if (form.upi_id && !/^[A-Za-z0-9._-]{2,100}@[A-Za-z0-9.-]{2,50}$/.test(form.upi_id)) return setNotice("Enter a valid UPI ID, or leave it blank.");
    setNotice("");
    setReview(true);
  }

  if (review) return <div className="smartqr-auth-wrap smartqr-onboarding-review"><section className="smartqr-form-card">
    <span className="smartqr-eyebrow">STEP 2 OF 3 · REVIEW</span><h1>Review your shop details</h1>
    <p>Confirm the information before creating your secure owner account.</p>
    <div className="smartqr-review-list">
      <p><b>Shop name</b><span>{form.shop_name}</span></p><p><b>Owner</b><span>{form.owner_name}</span></p>
      <p><b>Business phone</b><span>{form.phone}</span></p><p><b>Category</b><span>{form.category}</span></p>
      <p><b>Address</b><span>{form.address || "Not provided"}</span></p><p><b>Description</b><span>{form.description || "Not provided"}</span></p>
      <p><b>Contact email</b><span>{form.email || "Not provided"}</span></p>
      <p><b>WhatsApp</b><span>{form.whatsapp_number || "Not provided"}</span></p><p><b>UPI ID</b><span>{form.upi_id || "Not provided"}</span></p><p><b>Google Reviews</b><span>{form.google_reviews_url || "Not provided"}</span></p>
    </div>
    <div className="smartqr-auth-links"><button type="button" className="smartqr-outline" onClick={()=>setReview(false)}>Edit details</button>
      <button type="button" className="smartqr-primary" onClick={()=>onContinue({ ...form, public_display_consent: true })}>Continue to account setup</button></div>
  </section></div>;

  return <div className="smartqr-auth-wrap smartqr-onboarding-start"><section className="smartqr-form-card">
    <span className="smartqr-eyebrow">STEP 1 OF 3 · PERSONAL & SHOP DETAILS</span><h1>Register your shop</h1>
    <p>Enter your owner and shop details first. You will review them before creating your account.</p>
    <form className="smartqr-form" onSubmit={submit}>
      <label>Shop / business name *<input required minLength={2} maxLength={100} value={form.shop_name} onChange={e=>set("shop_name",e.target.value)} placeholder="Enter your shop name"/></label>
      <label>Owner full name *<input required minLength={2} maxLength={100} value={form.owner_name} onChange={e=>set("owner_name",e.target.value)} placeholder="Full name"/></label>
      <label>Business phone number *<input required type="tel" value={form.phone} onChange={e=>set("phone",e.target.value)} placeholder="+91 98765 43210"/></label>
      <label>Business category *<select required value={form.category} onChange={e=>set("category",e.target.value)}>{categories.map(v=><option key={v}>{v}</option>)}</select></label>
      <label>Shop address *<textarea required rows={2} maxLength={300} value={form.address} onChange={e=>set("address",e.target.value)} placeholder="Area, city, district"/></label>
      <label>Short description<textarea rows={3} maxLength={600} value={form.description} onChange={e=>set("description",e.target.value)} placeholder="Describe your shop and services"/></label>
      <label>Public contact email (optional)<input type="email" value={form.email} onChange={e=>set("email",e.target.value)} placeholder="Customer contact email"/></label>
      <div className="smartqr-two-col"><label>WhatsApp number<input type="tel" value={form.whatsapp_number} onChange={e=>set("whatsapp_number",e.target.value)} placeholder="91XXXXXXXXXX"/></label>
        <label>UPI ID<input value={form.upi_id} onChange={e=>set("upi_id",e.target.value)} placeholder="name@bank"/></label></div>
      <label>Facebook URL<input type="url" value={form.facebook_url} onChange={e=>set("facebook_url",e.target.value)} placeholder="https://facebook.com/yourshop"/></label>
      <label>Instagram URL<input type="url" value={form.instagram_url} onChange={e=>set("instagram_url",e.target.value)} placeholder="https://instagram.com/yourshop"/></label>
      <label>Google Reviews link (optional)<input type="url" value={form.google_reviews_url} onChange={e=>set("google_reviews_url",e.target.value)} placeholder="https://g.page/r/your-review-link"/></label>
      <label className="smartqr-consent-check"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} required/><span>I confirm that I own or am authorised to represent this shop, and agree to public display of the details I provide. I can hide the profile later.</span></label>
      {notice && <div className="smartqr-notice is-error" role="alert">{notice}</div>}
      <button className="smartqr-primary" type="submit"><Store size={17}/> Review and continue</button>
    </form>
    <div className="smartqr-auth-links"><button type="button" className="smartqr-text-link" onClick={onSignIn}>Already have a shop account? Sign in</button></div>
  </section></div>;
}

function Registration({ userId, onCreated }: { userId: string; onCreated: (shop: Shop) => void }) {
  const [form, setForm] = useState<ShopForm>(emptyForm);
  const [file, setFile] = useState<File | null>(null);
  const [publicConsent, setPublicConsent] = useState(false);
  const preview = useMemo(() => file ? URL.createObjectURL(file) : "", [file]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const set = (key: keyof ShopForm, value: string) => setForm(old => ({...old,[key]:value}));
  useEffect(() => {
    return () => { if (preview) URL.revokeObjectURL(preview); };
  }, [preview]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    if (!publicConsent) return setNotice("Please confirm that your shop details may be displayed on your public shop page.");
    if (file && (!["image/jpeg","image/png","image/webp"].includes(file.type) || file.size > 2*1024*1024))
      return setNotice("Use a JPG, PNG or WebP logo up to 2 MB.");
    if (file && !(await hasValidImageSignature(file)))
      return setNotice("The selected file does not match its image format. Choose a valid JPG, PNG or WebP logo.");
    if (!/^\+?[0-9]{10,15}$/.test(form.phone.replace(/[\s()-]/g,"")))
      return setNotice("Enter a valid phone number with country code if needed.");
    if (form.whatsapp_number && !/^[0-9]{10,15}$/.test(cleanPhone(form.whatsapp_number)))
      return setNotice("WhatsApp number must contain 10–15 digits.");
    if (!validHttpUrl(form.facebook_url) || !validHttpUrl(form.instagram_url) || !validGoogleReviewsUrl(form.google_reviews_url))
      return setNotice("Social and Google Reviews links must be valid http or https URLs.");
    if (form.upi_id && !/^[A-Za-z0-9._-]{2,100}@[A-Za-z0-9.-]{2,50}$/.test(form.upi_id))
      return setNotice("Enter a valid UPI ID, or leave it blank.");
    setBusy(true); setNotice("");
    const extension = file?.type === "image/png" ? "png" : file?.type === "image/webp" ? "webp" : "jpg";
    const path = file ? `${userId}/${crypto.randomUUID()}.${extension}` : null;
    let uploadedPath: string | null = null;
    try {
      const { data: existing, error: lookupError } = await supabase.from("shop_profiles").select("id,status,is_published").eq("owner_id", userId).maybeSingle();
      if (lookupError) throw lookupError;
      if (existing && !(["suspended", "archived"].includes(existing.status) && !existing.is_published)) throw new Error("This account already has an active shop. Sign in to manage it.");
      if (file && path) {
        const { error: uploadError } = await supabase.storage.from("shop-logos").upload(path, file, { contentType: file.type, upsert: false });
        if (uploadError) throw uploadError;
        uploadedPath = path;
      }
      const { data, error } = await supabase.functions.invoke("smart-shop-auth", {
        body: {
          action: "complete_registration",
          shop: {
            shop_name: form.shop_name.trim(), owner_name: form.owner_name.trim(),
            phone: form.phone.replace(/[\s()-]/g, ""), email: form.email.trim(),
            category: form.category, description: form.description.trim(), address: form.address.trim(),
            logo_path: path, facebook_url: form.facebook_url.trim(), instagram_url: form.instagram_url.trim(),
            google_reviews_url: form.google_reviews_url.trim(),
            whatsapp_number: form.whatsapp_number ? cleanPhone(form.whatsapp_number) : "",
            upi_id: form.upi_id.trim(), public_display_consent: publicConsent,
          },
        },
      });
      if (error) throw error;
      if (!data?.registered || !data?.shop?.id) throw new Error(data?.error || "Shop registration could not be completed.");
      onCreated(data.shop as Shop);
    } catch (error) {
      if (uploadedPath) await supabase.storage.from("shop-logos").remove([uploadedPath]);
      setNotice(error instanceof Error ? error.message : "Shop registration failed. Please try again.");
    } finally { setBusy(false); }
  }

  return <><section className="smartqr-hero">
    <span className="smartqr-eyebrow">PAID DIGITAL SHOP REGISTRATION</span>
    <h1>Give your shop a smart digital identity.</h1>
    <p>Register your shop details, choose an annual plan and complete secure payment. Your public profile and QR link are activated only after Razorpay confirms payment.</p>
    <div className="smartqr-trust"><span><ShieldCheck size={15}/> Secure owner account</span><span><QrCode size={15}/> Two QR styles</span><span><Store size={15}/> One shop per account</span></div>
  </section>
  <div className="smartqr-content-grid"><section className="smartqr-form-card">
    <div className="smartqr-card-heading"><span className="smartqr-step">01</span><div><h2>Shop information</h2><p>Fields marked * are required.</p></div></div>
    <form className="smartqr-form" onSubmit={submit}>
      <label>Shop name *<input required minLength={2} maxLength={100} value={form.shop_name} onChange={e=>set("shop_name",e.target.value)} placeholder="Your shop or business name"/></label>
      <div className="smartqr-two-col">
        <label>Owner full name *<input required minLength={2} maxLength={100} value={form.owner_name} onChange={e=>set("owner_name",e.target.value)} placeholder="Full name"/></label>
        <label>Business phone *<input required type="tel" value={form.phone} onChange={e=>set("phone",e.target.value)} placeholder="+91 98765 43210"/></label>
      </div>
      <div className="smartqr-two-col">
        <label>Contact email<input type="email" value={form.email} onChange={e=>set("email",e.target.value)} placeholder="Optional public email"/></label>
        <label>Business category *<select required value={form.category} onChange={e=>set("category",e.target.value)}>{categories.map(v=><option key={v}>{v}</option>)}</select></label>
      </div>
      <label>Shop address<textarea rows={2} maxLength={300} value={form.address} onChange={e=>set("address",e.target.value)} placeholder="Street, area, city, district"/></label>
      <label>Short description<textarea rows={3} maxLength={600} value={form.description} onChange={e=>set("description",e.target.value)} placeholder="What does your shop offer?"/></label>
      <div className="smartqr-card-heading"><span className="smartqr-step">02</span><div><h2>Shop logo <small>(optional)</small></h2><p>Add a JPG, PNG or WebP logo up to 2 MB. You can add it later.</p></div></div>
      <label className="smartqr-upload"><input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setFile(e.target.files?.[0] ?? null)}/><span><Upload size={20}/> {file ? file.name : "Choose a shop logo (optional)"}</span></label>
      {preview && <div className="smartqr-logo-preview"><img src={preview} alt="Shop logo preview"/><span>Logo preview</span></div>}
      <label className="smartqr-consent-check"><input type="checkbox" checked={publicConsent} onChange={e=>setPublicConsent(e.target.checked)} required/><span>I confirm that I own or am authorised to represent this shop, and I agree that the shop details and uploaded logo (if any) may be displayed on my public shop profile. I can hide the profile later.</span></label>
      <div className="smartqr-card-heading"><span className="smartqr-step">03</span><div><h2>Customer contact &amp; links</h2><p>Only details you provide are shown publicly.</p></div></div>
      <div className="smartqr-two-col">
        <label>WhatsApp number<input type="tel" value={form.whatsapp_number} onChange={e=>set("whatsapp_number",e.target.value)} placeholder="91XXXXXXXXXX"/></label>
        <label>UPI ID<input value={form.upi_id} onChange={e=>set("upi_id",e.target.value)} placeholder="name@bank"/></label>
      </div>
      <label>Facebook profile/page URL<input type="url" value={form.facebook_url} onChange={e=>set("facebook_url",e.target.value)} placeholder="https://facebook.com/yourshop"/></label>
      <label>Instagram profile URL<input type="url" value={form.instagram_url} onChange={e=>set("instagram_url",e.target.value)} placeholder="https://instagram.com/yourshop"/></label>
      <label>Google Reviews link (optional)<input type="url" value={form.google_reviews_url} onChange={e=>set("google_reviews_url",e.target.value)} placeholder="https://g.page/r/your-review-link"/></label>
      
      {notice && <div className="smartqr-notice" role="alert">{notice}</div>}
      <button className="smartqr-primary" type="submit" disabled={busy}>{busy ? <LoaderCircle className="spin" size={17}/> : <Check size={17}/>} Register shop &amp; continue to plans</button>
    </form>
  </section><aside className="smartqr-side-card"><span className="smartqr-side-icon"><QrCode size={24}/></span><h3>What you get</h3><ul><li>Public digital shop profile</li><li>Shop logo and contact buttons</li><li>WhatsApp, Facebook and Instagram links</li><li>UPI payment link (payment is not verified by QR)</li><li>Two branded QR download styles</li><li>One shop registration per account</li></ul><p className="smartqr-privacy-note">Your registration is saved privately in the payment waitlist. Your shop is not published and no customer QR link is activated until your selected annual plan is paid and verified.</p></aside></div></>;
}

function QRPreview({ shop, planCode, features }: { shop: Shop; planCode: string; features: Record<string, unknown> }) {
  const hasPremiumQr = planCode !== "free" && features.qr_styles === 2;
  const hasSvg = features.svg_downloads === true;
  const hasPrint = features.print_exports === true;
  const url = shopUrl(shop.slug);
  const image = qrUrl(shop.slug);
  const vectorImage = svgQrUrl(shop.slug);
  const [copied, setCopied] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(url); setCopied(true); window.setTimeout(()=>setCopied(false),1800); }
    catch { setCopied(false); }
  }
  return <section className="smartqr-resource-grid">
    <article className="smartqr-form-card"><h2>Logo-centred QR</h2><p>High error-correction QR with your shop logo in the centre. Scan-test it before bulk printing.</p>
      <div className="smartqr-qr-preview smartqr-qr-centred"><img src={image} alt={`QR code for ${shop.shop_name}`}/>{shop.logo_path && <img className="smartqr-qr-logo" src={logoUrl(shop.logo_path)} alt="Shop logo"/>}</div>
      <div className="smartqr-resource-actions">
        <a className="smartqr-outline" href={image} target="_blank" rel="noreferrer"><ExternalLink size={15}/> Open PNG</a>
        {hasSvg && <a className="smartqr-outline" href={vectorImage} target="_blank" rel="noreferrer"><ExternalLink size={15}/> Open SVG</a>}
      </div>
    </article>
    {hasPremiumQr && <article className="smartqr-form-card"><h2>Premium branded QR</h2><p>Branded QR artwork with your shop name and clear scan instruction.</p>
      <div className="smartqr-premium-qr"><div><img src={image} alt={`Premium QR code for ${shop.shop_name}`}/></div><b>{shop.shop_name}</b><small>SCAN TO VIEW OUR SHOP</small></div>
      <div className="smartqr-resource-actions">
        <a className="smartqr-outline" href={image} target="_blank" rel="noreferrer"><ExternalLink size={15}/> Open PNG</a>
        {hasSvg && <a className="smartqr-outline" href={vectorImage} target="_blank" rel="noreferrer"><ExternalLink size={15}/> Open SVG</a>}
      </div>
    </article>}
    <div className="smartqr-form-card smartqr-link-card"><h3>Your permanent shop link</h3><code>{url}</code><div className="smartqr-resource-actions">
      <button className="smartqr-outline" type="button" onClick={copy}><Copy size={15}/>{copied ? "Copied" : "Copy link"}</button>
      <a className="smartqr-outline" href={image} target="_blank" rel="noreferrer"><Download size={15}/> Open / save QR PNG</a>
      {hasSvg && <a className="smartqr-outline" href={vectorImage} target="_blank" rel="noreferrer"><Download size={15}/> Open vector SVG</a>}
      {hasPrint && <button className="smartqr-outline" type="button" onClick={()=>window.print()}><Download size={15}/> Print A4 / Save PDF</button>}
      {!hasPremiumQr && <p className="smartqr-privacy-note">Some QR design or download features are disabled for this plan. Contact support for upgrade options.</p>}
    </div></div>
    {hasPrint && <section className="smartqr-print-sheet" aria-label="A4 shop QR print sheet">
      <header><span>BABA'S SMART SHOP QR</span><small>YOUR TRUST, OUR SERVICE.</small></header>
      <div className="smartqr-print-brand">{shop.logo_path && <img src={logoUrl(shop.logo_path)} alt="Shop logo"/>}<div><span className="smartqr-print-kicker">YOUR LOCAL BUSINESS, ONE SCAN AWAY</span><h1>{shop.shop_name}</h1><p>{shop.category}</p></div></div>
      {shop.description && <p className="smartqr-print-description">{shop.description}</p>}
      <div className="smartqr-print-main">
        <div className="smartqr-print-code"><img src={image} alt="Scan to open the digital shop profile"/>{shop.logo_path && <img className="smartqr-print-logo" src={logoUrl(shop.logo_path)} alt="Shop logo"/>}</div>
        <div className="smartqr-print-cta"><span className="smartqr-print-kicker">DISCOVER · CONNECT · SUPPORT</span><h2>SCAN TO CONNECT</h2><p>Everything about our shop is available in one place.</p>
          <div className="smartqr-print-services">
            {shop.phone && <span>☎ Call</span>}
            {shop.whatsapp_number && <span>◉ WhatsApp</span>}
            {shop.upi_id && <span>₹ UPI / Google Pay</span>}
            {shop.instagram_url && <span>◎ Instagram</span>}
            {shop.facebook_url && <span>f Facebook</span>}
            {shop.google_reviews_url && <span>★ Google Reviews</span>}
            {shop.address && <span>⌖ Directions</span>}
          </div>
          <strong>THANK YOU FOR SUPPORTING LOCAL BUSINESS</strong>
        </div>
      </div>
      <code>{url}</code>
      <footer><span>BABA'S SMART SHOP QR</span><span>Powered by BABA'S CYBER CAFE · Srinagar, Jammu &amp; Kashmir</span></footer>
    </section>}
  </section>;
}

type ShopAnalytics = { total: number; today: number; daily: { date: string; visits: number }[] };

function AnalyticsPanel({ shopId, planCode, features }: { shopId: string; planCode: string; features: Record<string, unknown> }) {
  const analyticsDays = Number(features.analytics_days) > 0 ? Number(features.analytics_days) : 30;
  const [analytics, setAnalytics] = useState<ShopAnalytics | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    if (!supabase || features.analytics !== true) return;
    let live = true;
    void Promise.resolve(supabase.rpc("get_shop_scan_analytics", { p_shop_id: shopId, p_days: analyticsDays })).then(({ data, error }) => {
      if (!live) return;
      if (error || !data || (data as {entitled?:boolean}).entitled !== true || !Array.isArray((data as ShopAnalytics).daily)) {
        setUnavailable(true);
        return;
      }
      setAnalytics(data as ShopAnalytics);
      setUnavailable(false);
    }).catch(() => {
      if (live) setUnavailable(true);
    });
    return () => { live = false; };
  }, [shopId, planCode, features.analytics, analyticsDays]);
  const maxVisits = Math.max(1, ...(analytics?.daily.map(day => day.visits) ?? [0]));
  return <section className="smartqr-form-card smartqr-analytics">
    <div className="smartqr-card-heading"><span className="smartqr-step"><QrCode size={18}/></span><div><h2>Shop scan analytics</h2><p>{analyticsDays > 30 ? "Last 12 months" : "Last 30 days"} · India time</p></div></div>
    {features.analytics !== true ? <p className="smartqr-privacy-note">Scan analytics are available on plans where this feature is enabled. Check your plan details or contact support.</p>
      : unavailable ? <p className="smartqr-privacy-note">Scan analytics are temporarily unavailable. Please refresh later.</p>
      : !analytics ? <p className="smartqr-privacy-note">Loading scan activity…</p>
      : <>
        <div className="smartqr-analytics-totals"><div><small>Estimated visits</small><b>{analytics.total.toLocaleString("en-IN")}</b></div><div><small>Today</small><b>{analytics.today.toLocaleString("en-IN")}</b></div></div>
        <div className="smartqr-chart" role="img" aria-label={`${analyticsDays > 30 ? "Monthly" : "Daily"} estimated unique IP visits for the ${analyticsDays > 30 ? "last 12 months" : "last 30 days"}`}>
          {analytics.daily.map(day=><div className="smartqr-chart-column" key={day.date} title={`${day.date}: ${day.visits} visits`}><span style={{height:`${Math.max(3,day.visits/maxVisits*100)}%`}}/><small>{analyticsDays > 30 ? day.date.slice(2,7) : day.date.slice(8)}</small></div>)}
        </div>
        <p className="smartqr-privacy-note">Approximate unique IP addresses per day. Raw IP addresses are not stored; shared networks and changing IPs can affect counts.</p>
      </>}
  </section>;
}

type CustomerServiceRequest = {
  id: string; subject: string; description: string; status: string; priority: string; created_at: string;
};

function CustomerServiceRequests({ shopId, ownerId }: { shopId: string; ownerId: string }) {
  const [requests, setRequests] = useState<CustomerServiceRequest[]>([]);
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadingRequests, setLoadingRequests] = useState(true);
  const [notice, setNotice] = useState("");
  const refresh = useCallback(async () => {
    if (!supabase) { setLoadingRequests(false); return; }
    setLoadingRequests(true);
    try {
      const { data, error } = await supabase.from("shop_service_requests")
        .select("id,subject,description,status,priority,created_at")
        .eq("shop_id", shopId).order("created_at", { ascending: false }).limit(20);
      if (error) throw error;
      setRequests((data ?? []) as CustomerServiceRequest[]);
      setNotice("");
    } catch {
      setNotice("Your service requests could not be loaded. Please refresh later.");
    } finally {
      setLoadingRequests(false);
    }
  }, [shopId]);
  useEffect(() => {
    if (!supabase) return;
    let live = true;
    void Promise.resolve(supabase.from("shop_service_requests")
      .select("id,subject,description,status,priority,created_at")
      .eq("shop_id", shopId).order("created_at", { ascending: false }).limit(20))
      .then(({ data, error }) => {
        if (!live) return;
        if (error) setNotice("Your service requests could not be loaded. Please refresh later.");
        else setRequests((data ?? []) as CustomerServiceRequest[]);
        setLoadingRequests(false);
      }).catch(() => {
        if (live) {
          setNotice("Your service requests could not be loaded. Please refresh later.");
          setLoadingRequests(false);
        }
      });
    return () => { live = false; };
  }, [shopId]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!supabase || subject.trim().length < 3) return;
    setBusy(true); setNotice("");
    try {
      const { error } = await supabase.from("shop_service_requests").insert({
        shop_id: shopId, created_by: ownerId, subject: subject.trim(), description: description.trim(),
        priority: "normal", status: "open",
      });
      if (error) throw error;
      setSubject(""); setDescription("");
      await refresh();
      setNotice("Request submitted. You can follow its progress below.");
    } catch {
      setNotice("We could not submit your request. Please try again or contact support@babacybercafe.in.");
    } finally {
      setBusy(false);
    }
  }
  return <section className="smartqr-form-card smartqr-customer-support">
    <div className="smartqr-card-heading"><span className="smartqr-step"><MessageCircle size={18}/></span><div><h2>Help &amp; service requests</h2><p>Send a request to BABA'S CYBER CAFE and track its progress here.</p></div></div>
    <form className="smartqr-form" onSubmit={submit}>
      <label>What do you need help with?<input required minLength={3} maxLength={120} value={subject} onChange={e=>setSubject(e.target.value)} placeholder="e.g. Update my shop contact number"/></label>
      <label>Details (optional)<textarea rows={2} maxLength={1000} value={description} onChange={e=>setDescription(e.target.value)} placeholder="Add any details that will help us assist you."/></label>
      <button className="smartqr-primary" disabled={busy || subject.trim().length < 3}>{busy ? <LoaderCircle className="spin" size={16}/> : <MessageCircle size={16}/>} Submit service request</button>
    </form>
    {notice && <div className="smartqr-notice" role="status">{notice}</div>}
    <div className="smartqr-customer-request-list"><h3>Your recent requests</h3>
      {loadingRequests ? <p>Loading your requests…</p> : requests.length === 0 ? <p>No requests yet. If you need help, submit the form above.</p> : requests.map(request=><article key={request.id}>
        <div><b>{request.subject}</b><small>{new Date(request.created_at).toLocaleString("en-IN")}</small>{request.description && <p>{request.description}</p>}</div>
        <span className={"smartqr-request-status status-"+request.status}>{request.status.replace(/_/g," ")}</span>
      </article>)}
    </div>
    <p className="smartqr-privacy-note">For urgent help, email support@babacybercafe.in or call +91 7006865909. Never share your UPI PIN or account password.</p>
  </section>;
}

function Dashboard({ shop, onShopUpdated }: { shop: Shop; onShopUpdated: (shop: Shop) => void }) {
  const [effectivePlan, setEffectivePlan] = useState("pending");
  const [effectiveFeatures, setEffectiveFeatures] = useState<Record<string, unknown>>({});
  const [editing, setEditing] = useState(false);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const logoPreview = useMemo(() => logoFile ? URL.createObjectURL(logoFile) : "", [logoFile]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [entitlementError, setEntitlementError] = useState("");
  useEffect(() => () => { if (logoPreview) URL.revokeObjectURL(logoPreview); }, [logoPreview]);
  const [form, setForm] = useState<ShopForm>({
    shop_name:shop.shop_name, owner_name:shop.owner_name, phone:shop.phone, email:shop.email ?? "",
    category:shop.category, description:shop.description, address:shop.address,
    facebook_url:shop.facebook_url ?? "", instagram_url:shop.instagram_url ?? "",
    whatsapp_number:shop.whatsapp_number ?? "", upi_id:shop.upi_id ?? "", google_reviews_url:shop.google_reviews_url ?? "",
  });
  const url = shopUrl(shop.slug);
  useEffect(() => {
    let live = true;
    void Promise.resolve().then(async () => {
      if (!supabase) throw new Error("Secure account service is unavailable.");
      const { data, error } = await supabase.rpc("get_shop_entitlement", { p_shop_id: shop.id });
      if (error) throw error;
      if (!live) return;
      if (!data?.plan_code) throw new Error("No active shop entitlement was returned.");
      setEntitlementError("");
      setEffectivePlan(data.plan_code);
      setEffectiveFeatures((data.features ?? {}) as Record<string, unknown>);
    }).catch(() => {
      if (live) setEntitlementError("Your plan status could not be verified. Refresh your dashboard before making a payment or changing your shop profile.");
    });
    return () => { live = false; };
  }, [shop.id, effectivePlan]);
  async function save(event: FormEvent) {
    event.preventDefault(); if (!supabase) return;
    if (!/^\+?[0-9]{10,15}$/.test(form.phone.replace(/[\s()-]/g,""))) return setNotice("Enter a valid business phone number.");
    if (form.whatsapp_number && !/^[0-9]{10,15}$/.test(cleanPhone(form.whatsapp_number))) return setNotice("WhatsApp number must contain 10–15 digits.");
    if (form.upi_id && !/^[A-Za-z0-9._-]{2,100}@[A-Za-z0-9.-]{2,50}$/.test(form.upi_id)) return setNotice("Enter a valid UPI ID, or leave it blank.");
    if (!validHttpUrl(form.facebook_url) || !validHttpUrl(form.instagram_url) || !validGoogleReviewsUrl(form.google_reviews_url)) return setNotice("Enter valid social and Google Reviews links.");
    if (logoFile && (!["image/jpeg","image/png","image/webp"].includes(logoFile.type) || logoFile.size > 2*1024*1024))
      return setNotice("Use a JPG, PNG or WebP logo up to 2 MB.");
    if (logoFile && !(await hasValidImageSignature(logoFile)))
      return setNotice("The selected file does not match its image format.");
    setBusy(true); setNotice("");
    let uploadedLogoPath: string | null = null;
    try {
      if (logoFile) {
        const extension = logoFile.type === "image/png" ? "png" : logoFile.type === "image/webp" ? "webp" : "jpg";
        uploadedLogoPath = `${shop.owner_id}/${crypto.randomUUID()}.${extension}`;
        const { error: uploadError } = await supabase.storage.from("shop-logos").upload(uploadedLogoPath, logoFile, { contentType: logoFile.type, upsert: false });
        if (uploadError) throw uploadError;
      }
      const { data, error } = await supabase.from("shop_profiles").update({
        shop_name:form.shop_name.trim(), owner_name:form.owner_name.trim(), phone:form.phone.replace(/[\s()-]/g,""),
        email:form.email.trim() || null, category:form.category, description:form.description.trim(),
        address:form.address.trim(), facebook_url:form.facebook_url.trim() || null,
        instagram_url:form.instagram_url.trim() || null, google_reviews_url:form.google_reviews_url.trim() || null, whatsapp_number:form.whatsapp_number ? cleanPhone(form.whatsapp_number) : null,
        upi_id:form.upi_id.trim() || null, ...(uploadedLogoPath ? { logo_path: uploadedLogoPath } : {}),
      }).eq("id",shop.id).select("*").single();
      if (error) throw error;
      const previousLogoPath = shop.logo_path;
      const committedLogoPath = uploadedLogoPath;
      uploadedLogoPath = null;
      onShopUpdated(data as Shop); setLogoFile(null); setEditing(false); setNotice("Shop details saved.");
      if (committedLogoPath && previousLogoPath) {
        const { error: cleanupError } = await supabase.storage.from("shop-logos").remove([previousLogoPath]);
        if (cleanupError) setNotice("Shop details saved. The previous logo could not be cleaned up automatically.");
      }
    } catch (error) {
      if (uploadedLogoPath) await supabase.storage.from("shop-logos").remove([uploadedLogoPath]);
      setNotice(error instanceof Error ? error.message : "Could not save shop details.");
    } finally { setBusy(false); }
  }
  async function setPublicConsent(next: boolean) {
    if (!supabase) return;
    setBusy(true); setNotice("");
    try {
      const { data, error } = await supabase.from("shop_profiles")
        .update({ public_display_consent: next })
        .eq("id", shop.id).select("*").single();
      if (error) throw error;
      onShopUpdated(data as Shop);
      setNotice(next ? "Public profile display consent enabled." : "Public profile hidden. Your QR link will show an unavailable page.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not update public display consent.");
    } finally { setBusy(false); }
  }
  async function logout() { await supabase?.auth.signOut(); }
  return <><div className="smartqr-dashboard-head"><div><span className="smartqr-eyebrow">SHOP OWNER DASHBOARD</span><h1>{shop.shop_name}</h1><p>Manage your shop identity, customer links and QR codes.</p></div><button className="smartqr-outline" onClick={logout}><LogOut size={15}/> Sign out</button></div>
    <div className="smartqr-status-row"><span>Plan: <b>{effectivePlan}</b></span><span>Status: <b className="smartqr-status status-approved">{shop.status}</b></span><span>Payment: <b>{effectivePlan === "pending" || effectivePlan === "expired" ? "Awaiting payment" : "Verified"}</b></span><span>Public profile: <b>{effectivePlan !== "pending" && effectivePlan !== "expired" && shop.public_display_consent ? "Published" : "Waitlisted"}</b></span></div>
    <div className="smartqr-metrics"><div><small>Shop ID</small><b>{shop.id.slice(0,8).toUpperCase()}</b></div><div><small>Plan</small><b>{effectivePlan.toUpperCase()}</b></div><div><small>QR access</small><b>{effectivePlan === "pending" || effectivePlan === "expired" ? "Locked" : "Active"}</b></div><div><small>Publication</small><b>{effectivePlan === "pending" || effectivePlan === "expired" ? "Waitlist" : "Published"}</b></div></div>
    {entitlementError && <div className="smartqr-notice" role="alert">{entitlementError}</div>}
    <SmartShopPlans shopId={shop.id} planCode={shop.plan_code} planExpiresAt={shop.plan_expires_at} serviceExpiresAt={shop.service_addon_expires_at} onEntitlementChange={setEffectivePlan}/><AnalyticsPanel shopId={shop.id} planCode={effectivePlan} features={effectiveFeatures}/>{effectiveFeatures.priority_support === true || effectiveFeatures.assisted_setup === true ? <CustomerServiceRequests shopId={shop.id} ownerId={shop.owner_id}/> : <section className="smartqr-form-card smartqr-customer-support"><h2>Priority support</h2><p>Dedicated service requests are included with Pro and Business plans. Upgrade your plan to unlock priority support and request tracking.</p></section>}<div className="smartqr-dashboard-grid"><section className="smartqr-form-card"><div className="smartqr-card-heading"><span className="smartqr-step"><Store size={18}/></span><div><h2>Shop profile</h2><p>Your customer-facing details.</p></div></div>
      <div className="smartqr-profile-row">{shop.logo_path ? <img src={logoUrl(shop.logo_path)} alt="Shop logo"/> : <span className="smartqr-profile-logo-fallback"><Store size={24}/></span>}<div><b>{shop.shop_name}</b><small>{shop.category} · {shop.owner_name}</small>{effectivePlan !== "pending" && effectivePlan !== "expired" ? <a href={url} target="_blank" rel="noreferrer">View public profile <ArrowUpRight size={13}/></a> : <small>Your public link will activate after verified payment.</small>}</div></div>
      <div className="smartqr-profile-facts"><p><Phone size={15}/> {shop.phone}</p>{shop.address && <p><MapPin size={15}/> {shop.address}</p>}{shop.whatsapp_number && <p><MessageCircle size={15}/> {shop.whatsapp_number}</p>}</div>
      <button className="smartqr-primary" onClick={()=>{setEditing(v=>!v);setNotice("");}}>{editing ? "Close editor" : "Edit shop details"}</button>
      <button className="smartqr-outline smartqr-consent-toggle" type="button" disabled={busy} onClick={()=>void setPublicConsent(!shop.public_display_consent)}>{busy ? "Updating…" : shop.public_display_consent ? "Hide public profile" : "Re-enable public profile"}</button>
      {notice && !editing && <div className="smartqr-notice" role="status">{notice}</div>}
      {editing && <form className="smartqr-form smartqr-inline-form" onSubmit={save}>
        <label>Replace shop logo · JPG/PNG/WebP · Max 2 MB<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setLogoFile(e.target.files?.[0] ?? null)}/></label>
        {logoPreview && <div className="smartqr-logo-preview"><img src={logoPreview} alt="New shop logo preview"/><span>New logo preview</span></div>}
        {(["shop_name","owner_name","phone","email","category","address","description","whatsapp_number","upi_id","facebook_url","instagram_url","google_reviews_url"] as (keyof ShopForm)[]).map(key=><label key={key}>{key.replace(/_/g," ").replace(/^./,c=>c.toUpperCase())}<input value={form[key]} onChange={e=>setForm(old=>({...old,[key]:e.target.value}))}/></label>)}
        {notice && <div className="smartqr-notice" role="status">{notice}</div>}<button className="smartqr-primary" disabled={busy}>{busy ? "Saving…" : <><Save size={16}/> Save changes</>}</button>
      </form>}
    </section><aside className="smartqr-side-card"><span className="smartqr-side-icon"><ShieldCheck size={24}/></span><h3>Account &amp; security</h3><ul><li>One shop linked to this account</li><li>Shop ID and QR link remain stable</li><li>Public details are editable anytime</li><li>Plan and publication status are protected</li></ul><p className="smartqr-privacy-note">Need help? Contact support@babacybercafe.in</p></aside></div>
    {effectivePlan !== "pending" && effectivePlan !== "expired" && <QRPreview shop={shop} planCode={effectivePlan} features={effectiveFeatures} />}
  </>;
}

function PublicShop({ slug }: { slug: string }) {
  const [searchParams] = useSearchParams();
  const sourceParam = searchParams.get("src") ?? "direct";
  const source = (["qr", "direct", "social", "other"].includes(sourceParam) ? sourceParam : "other") as "qr" | "direct" | "social" | "other";
  const [result, setResult] = useState<{ slug: string | undefined; shop: PublicShopProfile | null; loading: boolean }>({slug, shop: null, loading: Boolean(supabase)});
  useEffect(() => {
    if (!supabase) return;
    let live = true;
    void Promise.resolve(supabase.rpc("get_public_shop_profile", { p_slug: slug })).then(({data,error}) => {
      if (!live) return;
      setResult({slug, shop: !error && data ? data as PublicShopProfile : null, loading: false});
    }).catch(() => {
      if (live) setResult({slug, shop: null, loading: false});
    });
    return () => { live = false; };
  }, [slug]);
  useEffect(() => {
    if (isPreviewHost || !supabase) return;
    void Promise.resolve(supabase.functions.invoke("shop-scan", { body: { slug, source } })).catch(() => {
      // Public profile rendering must not fail when optional analytics is unavailable.
    });
  }, [slug, source]);
  const shop = result.slug === slug ? result.shop : null;
  const loading = Boolean(supabase && (result.slug !== slug || result.loading));
  if (loading) return <Shell><div className="smartqr-empty">Loading shop profile…</div></Shell>;
  if (!shop) return <Shell><div className="smartqr-public-card"><h1>Shop not found</h1><p>This shop link may be unavailable or the shop is not currently published.</p><Link className="smartqr-primary" to="/">Visit BABA'S CYBER CAFE</Link></div></Shell>;
  const logo = logoUrl(String(shop.logo_path ?? ""));
  const whatsapp = String(shop.whatsapp_number ?? "").replace(/\D/g,"");
  const phone = String(shop.phone ?? "").replace(/[^+\d]/g,"");
  const upi = String(shop.upi_id ?? "");
  const maps = shop.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(String(shop.address))}` : "";
  return <Shell><article className="smartqr-public-card">
    {logo && <img className="smartqr-shop-logo" src={logo} alt={`${shop.shop_name} logo`}/>}
    <span className="smartqr-category">{shop.category}</span><h1>{shop.shop_name}</h1>
    {shop.description && <p>{shop.description}</p>}
    {shop.address && <p className="smartqr-public-address"><MapPin size={16}/>{shop.address}</p>}
    <div className="smartqr-public-actions">
      {phone && <a href={`tel:${phone}`}><Phone size={17}/> Call shop</a>}
      {whatsapp && <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer"><MessageCircle size={17}/> WhatsApp</a>}
      {upi && <a href={`upi://pay?pa=${encodeURIComponent(upi)}&pn=${encodeURIComponent(String(shop.shop_name))}`}><QrCode size={17}/> Pay by UPI</a>}
      {maps && <a href={maps} target="_blank" rel="noreferrer"><MapPin size={17}/> Directions</a>}
    </div>
    <div>{shop.facebook_url && <a className="smartqr-social-link" href={shop.facebook_url} target="_blank" rel="noreferrer"><Facebook size={15}/> Facebook</a>}
      {shop.instagram_url && <a className="smartqr-social-link" href={shop.instagram_url} target="_blank" rel="noreferrer"><Instagram size={15}/> Instagram</a>}
      {shop.google_reviews_url && <a className="smartqr-social-link" href={shop.google_reviews_url} target="_blank" rel="noreferrer"><ExternalLink size={15}/> Leave a Google review</a>}</div>
    {upi && <small>UPI opens your payment app. This QR profile does not verify or confirm a payment.</small>}<small>Digital shop profile · BABA'S SMART SHOP QR</small>
  </article></Shell>;
}

function PasswordRecoveryPanel({ onComplete }: { onComplete: () => void }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    if (password.length < 8) return setNotice("Choose a password with at least 8 characters.");
    if (password !== confirm) return setNotice("The passwords do not match.");
    setBusy(true); setNotice("");
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      clearPasswordRecoveryPending();
      setNotice("Your password has been updated securely.");
      onComplete();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not update your password. Request a new reset link.");
    } finally { setBusy(false); }
  }
  return <section className="smartqr-form-card smartqr-recovery-card">
    <span className="smartqr-eyebrow">SECURE ACCOUNT RECOVERY</span>
    <h1>Choose a new password</h1>
    <p>Use at least 8 characters. Do not reuse your email password from another service.</p>
    <form className="smartqr-form" onSubmit={submit}>
      <label>New password<input type="password" autoComplete="new-password" minLength={8} required value={password} onChange={e=>setPassword(e.target.value)}/></label>
      <label>Confirm new password<input type="password" autoComplete="new-password" minLength={8} required value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>
      {notice && <div className="smartqr-notice" role="status">{notice}</div>}
      <button className="smartqr-primary" disabled={busy}>{busy ? <LoaderCircle className="spin" size={17}/> : <ShieldCheck size={17}/>} Update password</button>
    </form>
  </section>;
}

export default function SmartShopQR() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { userId, loading } = useShopSession();
  const [shopResult, setShopResult] = useState<{ userId: string; shop: Shop | null } | null>(null);
  const [registrationDraft, setRegistrationDraft] = useState<RegistrationDraft | null>(null);
  const [usernameReady, setUsernameReady] = useState<boolean | null>(null);
  const [bootstrapError, setBootstrapError] = useState("");
  const [bootstrapAttempt, setBootstrapAttempt] = useState(0);
  const [showLogin, setShowLogin] = useState(false);
  useEffect(() => {
    if (isPreviewHost || !userId || !supabase) return;
    let live = true;
    const client = supabase;
    void (async () => {
      const { data } = await client.auth.getUser();
      if (!live) return;
      const user = data.user;
      const value = user?.user_metadata?.smart_shop_username;
      const validUsername = typeof value === "string" && /^[a-z0-9_]{3,24}$/.test(value);
      const hasDraft = Boolean(user?.user_metadata?.smart_shop_registration_draft);
      if (validUsername) {
        if (hasDraft) { setUsernameReady(true); return; }
        const { data: existingShop } = await client.from("shop_profiles").select("id").eq("owner_id", userId).limit(1).maybeSingle();
        if (!live) return;
        if (existingShop) {
          const { error } = await client.functions.invoke("smart-shop-auth", { body: { action: "claim_username" } });
          if (!live) return;
          setUsernameReady(!error);
          return;
        }
        setUsernameReady(true);
        return;
      }
      setUsernameReady(false);
    })().catch(() => {
      if (live) setUsernameReady(false);
    });
    return () => { live = false; };
  }, [userId]);
  useEffect(() => {
    if (isPreviewHost || !userId || !supabase) return;
    const client = supabase;
    let live = true;
    void (async () => {
      const [{ data: existing, error: lookupError }, { data: authData }] = await Promise.all([
        client.from("shop_profiles").select("*").eq("owner_id", userId).maybeSingle(),
        client.auth.getUser(),
      ]);
      if (!live) return;
      if (lookupError) {
        setBootstrapError("Your shop profile could not be loaded. " + lookupError.message);
        setShopResult({ userId, shop: null });
        return;
      }
      if (existing) {
        if (["suspended", "archived"].includes(existing.status) && !existing.is_published) {
          setShopResult({ userId, shop: null });
          return;
        }
        setShopResult({ userId, shop: existing as Shop });
        return;
      }
      const rawDraft = authData.user?.user_metadata?.smart_shop_registration_draft;
      if (!rawDraft || typeof rawDraft !== "object") { setShopResult({ userId, shop: null }); return; }
      const draft = rawDraft as Partial<RegistrationDraft>;
      const shopName = typeof draft.shop_name === "string" ? draft.shop_name.trim() : "";
      const ownerName = typeof draft.owner_name === "string" ? draft.owner_name.trim() : "";
      const phone = typeof draft.phone === "string" ? draft.phone.replace(/[\s()-]/g, "") : "";
      if (shopName.length < 2 || ownerName.length < 2 || !/^\+?[0-9]{10,15}$/.test(phone) || draft.public_display_consent !== true) {
        setShopResult({ userId, shop: null }); return;
      }
      const { data: completed, error: completeError } = await client.functions.invoke("smart-shop-auth", {
        body: {
          action: "complete_registration",
          shop: {
            shop_name: shopName, owner_name: ownerName, phone,
            email: typeof draft.email === "string" && draft.email.trim() ? draft.email.trim() : authData.user?.email ?? "",
            category: categories.includes(String(draft.category)) ? draft.category : "Other",
            description: typeof draft.description === "string" ? draft.description.trim().slice(0, 600) : "",
            address: typeof draft.address === "string" ? draft.address.trim().slice(0, 300) : "",
            facebook_url: typeof draft.facebook_url === "string" && validHttpUrl(draft.facebook_url) ? draft.facebook_url.trim() : "",
            instagram_url: typeof draft.instagram_url === "string" && validHttpUrl(draft.instagram_url) ? draft.instagram_url.trim() : "",
            google_reviews_url: typeof draft.google_reviews_url === "string" && validGoogleReviewsUrl(draft.google_reviews_url) ? draft.google_reviews_url.trim() : "",
            whatsapp_number: typeof draft.whatsapp_number === "string" ? cleanPhone(draft.whatsapp_number) : "",
            upi_id: typeof draft.upi_id === "string" ? draft.upi_id.trim() : "",
            public_display_consent: true,
          },
        },
      });
      if (!live) return;
      if (completeError || !completed?.registered || !completed?.shop?.id) {
        const { data: recovered } = await client.from("shop_profiles").select("*").eq("owner_id", userId).limit(1).maybeSingle();
        if (live) {
          setBootstrapError(completeError?.message || "Your shop details could not be saved. Please retry.");
          setShopResult({ userId, shop: recovered as Shop | null });
        }
        return;
      }
      setBootstrapError("");
      setUsernameReady(true);
      if (live) setShopResult({ userId, shop: completed.shop as Shop });
    })().catch((error) => {
      if (live) {
        setBootstrapError(error instanceof Error ? error.message : "Your shop workspace could not be loaded. Please retry.");
        setShopResult({ userId, shop: null });
      }
    });
    return () => { live = false; };
  }, [userId, bootstrapAttempt]);
  if (isPreviewHost && !slug) return <Shell><div className="smartqr-empty"><h2>Preview environment</h2><p>Shop registration, sign-in and password recovery are disabled here to protect live customer accounts. Use this preview to inspect the interface only.</p></div></Shell>;
  if (slug) return <PublicShop slug={slug}/>;
  if (hasPendingPasswordRecovery()) return <Shell><PasswordRecoveryPanel onComplete={()=>navigate("/smart-shop-qr",{replace:true})}/></Shell>;
  const shop = userId && shopResult?.userId === userId ? shopResult.shop : null;
  const checking = Boolean(userId && (!shopResult || shopResult.userId !== userId));
  const accountChecking = Boolean(userId && usernameReady === null);
  if (loading || checking || accountChecking) return <Shell><div className="smartqr-empty">Loading your secure shop workspace…</div></Shell>;
  return <Shell>{!supabase ? <div className="smartqr-empty">Secure account service is unavailable. Please contact BABA'S CYBER CAFE.</div>
    : !userId ? (registrationDraft ? <AuthPanel onDone={()=>{}} draft={registrationDraft}/> : showLogin ? <AuthPanel onDone={()=>setShowLogin(false)} initialMode="login"/> : <RegistrationStart onContinue={setRegistrationDraft} onSignIn={()=>setShowLogin(true)}/>)
    : usernameReady === false ? <UsernameSetupPanel onSaved={()=>{setUsernameReady(true);setBootstrapError("");setShopResult(null);setBootstrapAttempt(value=>value+1);}}/>
    : bootstrapError && !shop ? <div className="smartqr-empty" role="alert"><h2>Registration needs one more step</h2><p>{bootstrapError}</p><button className="smartqr-primary" type="button" onClick={()=>{setBootstrapError("");setShopResult(null);setBootstrapAttempt(value=>value+1);}}>Retry secure setup</button></div>
    : shop ? <Dashboard shop={shop} onShopUpdated={updated=>setShopResult({userId,shop:updated})}/>
    : <Registration userId={userId} onCreated={created=>{setShopResult({userId,shop:created});navigate("/smart-shop-qr",{replace:true});}}/>}</Shell>;
}


export function SmartShopQRAdmin() {
  return <SmartShopQRControlCentre />;
}
