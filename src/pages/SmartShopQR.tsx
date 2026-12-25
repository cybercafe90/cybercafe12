import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft, ArrowUpRight, Check, Copy, Download,
  ExternalLink, Facebook, Instagram, LoaderCircle, LogIn, LogOut, MapPin,
  MessageCircle, Phone, QrCode, Save, ShieldCheck, Store, Upload,
} from "lucide-react";
import { supabase } from "../lib/supabase";
import SmartShopPlans from "../components/SmartShopPlans";
import "../smart-qr.css";
import "../smart-shop-qr-extra.css";

type Shop = {
  id: string; owner_id: string; shop_name: string; slug: string; owner_name: string;
  phone: string; email: string | null; category: string; description: string;
  address: string; logo_path: string; facebook_url: string | null;
  instagram_url: string | null; whatsapp_number: string | null; upi_id: string | null;
  plan_code: string; plan_expires_at?: string | null; service_addon_expires_at?: string | null; status: string; is_published: boolean; public_display_consent: boolean;
};

type PublicShopProfile = Pick<Shop, "shop_name" | "slug" | "owner_name" | "phone" | "email" | "category" | "description" | "address" | "logo_path" | "facebook_url" | "instagram_url" | "whatsapp_number" | "upi_id">;

type ShopForm = {
  shop_name: string; owner_name: string; phone: string; email: string;
  category: string; description: string; address: string; facebook_url: string;
  instagram_url: string; whatsapp_number: string; upi_id: string;
};

const emptyForm: ShopForm = {
  shop_name: "", owner_name: "", phone: "", email: "", category: "Grocery",
  description: "", address: "", facebook_url: "", instagram_url: "",
  whatsapp_number: "", upi_id: "",
};
const categories = ["Grocery", "Medical", "Clothing", "Electronics", "Restaurant", "Handloom", "Salon", "Other"];
const origin = (import.meta.env.VITE_PUBLIC_SITE_URL || window.location.origin).replace(/\/$/, "");
const isPreviewHost = window.location.hostname.endsWith(".pages.dev");
const shopUrl = (slug: string) => `${origin}/shop/${encodeURIComponent(slug)}`;
const qrTargetUrl = (slug: string) => `${shopUrl(slug)}?src=qr`;
const qrUrl = (slug: string) => `https://api.qrserver.com/v1/create-qr-code/?size=900x900&ecc=H&qzone=4&format=png&data=${encodeURIComponent(qrTargetUrl(slug))}`;
const svgQrUrl = (slug: string) => `https://api.qrserver.com/v1/create-qr-code/?size=900x900&ecc=H&qzone=4&format=svg&data=${encodeURIComponent(qrTargetUrl(slug))}`;

function cleanPhone(value: string) { return value.replace(/[^0-9]/g, ""); }
function slugify(value: string) {
  return value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 61);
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
function logoUrl(path: string) {
  if (!supabase || !path) return "";
  return supabase.storage.from("shop-logos").getPublicUrl(path).data.publicUrl;
}
function useShopSession() {
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(supabase));
  useEffect(() => {
    if (!supabase) return;
    let live = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (live) { setUserId(data.user?.id ?? null); setLoading(false); }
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

function AuthPanel({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<"register" | "login">("register");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return setNotice("Secure account service is not configured. Please contact support.");
    setBusy(true); setNotice("");
    try {
      if (mode === "register") {
        const { data, error } = await supabase.auth.signUp({ email: email.trim().toLowerCase(), password });
        if (error) throw error;
        if (data.session) onDone();
        else setNotice("Account created. Check your email for the verification link, then sign in here.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
        if (error) throw error;
        onDone();
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to complete account request.");
    } finally { setBusy(false); }
  }
  return <div className="smartqr-auth-wrap"><section className="smartqr-form-card">
    <span className="smartqr-eyebrow">SHOP OWNER ACCOUNT</span>
    <h1>{mode === "register" ? "Create your shop account" : "Welcome back"}</h1>
    <p>One account can register one shop. Your email and password secure your shop dashboard.</p>
    <form className="smartqr-form" onSubmit={submit}>
      <label>Email address<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/></label>
      <label>Password<input type="password" autoComplete={mode === "register" ? "new-password" : "current-password"} minLength={8} required value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 8 characters"/></label>
      {notice && <div className="smartqr-notice" role="status">{notice}</div>}
      <button className="smartqr-primary" disabled={busy || !supabase}>{busy ? <LoaderCircle className="spin" size={17}/> : <LogIn size={17}/>} {mode === "register" ? "Create account" : "Sign in"}</button>
    </form>
    <div className="smartqr-auth-links"><button type="button" className="smartqr-text-link" onClick={()=>{setMode(mode === "register" ? "login" : "register");setNotice("");}}>
      {mode === "register" ? "Already registered? Sign in" : "New shop owner? Create account"}
    </button></div>
    <p className="smartqr-privacy-note">Do not enter Aadhaar, PAN, bank passwords or UPI PIN. We never ask for your UPI PIN.</p>
  </section></div>;
}

function Registration({ userId, onCreated }: { userId: string; onCreated: (shop: Shop) => void }) {
  const [form, setForm] = useState<ShopForm>(emptyForm);
  const [file, setFile] = useState<File | null>(null);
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
    if (!file) return setNotice("Upload your shop logo to continue. A logo is mandatory.");
    if (!["image/jpeg","image/png","image/webp"].includes(file.type) || file.size > 2*1024*1024)
      return setNotice("Use a JPG, PNG or WebP logo up to 2 MB.");
    if (!(await hasValidImageSignature(file)))
      return setNotice("The selected file does not match its image format. Choose a valid JPG, PNG or WebP logo.");
    if (!/^\+?[0-9]{10,15}$/.test(form.phone.replace(/[\s()-]/g,"")))
      return setNotice("Enter a valid phone number with country code if needed.");
    if (form.whatsapp_number && !/^[0-9]{10,15}$/.test(cleanPhone(form.whatsapp_number)))
      return setNotice("WhatsApp number must contain 10–15 digits.");
    if (!validHttpUrl(form.facebook_url) || !validHttpUrl(form.instagram_url))
      return setNotice("Social links must be valid http or https URLs.");
    if (form.upi_id && !/^[A-Za-z0-9._-]{2,100}@[A-Za-z0-9.-]{2,50}$/.test(form.upi_id))
      return setNotice("Enter a valid UPI ID, or leave it blank.");
    setBusy(true); setNotice("");
    const extension = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = `${userId}/${crypto.randomUUID()}.${extension}`;
    let uploadedPath: string | null = null;
    try {
      const { data: existing, error: lookupError } = await supabase.from("shop_profiles").select("id").eq("owner_id", userId).maybeSingle();
      if (lookupError) throw lookupError;
      if (existing) throw new Error("This account already has a registered shop. Sign in to manage it.");
      const { error: uploadError } = await supabase.storage.from("shop-logos").upload(path, file, { contentType: file.type, upsert: false });
      if (uploadError) throw uploadError;
      uploadedPath = path;
      const { data, error } = await supabase.from("shop_profiles").insert({
        owner_id: userId, shop_name: form.shop_name.trim(), slug: (slugify(form.shop_name).slice(0,57) || "shop") + "-" + userId.slice(0,12),
        owner_name: form.owner_name.trim(), phone: form.phone.replace(/[\s()-]/g,""),
        email: form.email.trim() || null, category: form.category, description: form.description.trim(),
        address: form.address.trim(), logo_path: path, facebook_url: form.facebook_url.trim() || null,
        instagram_url: form.instagram_url.trim() || null,
        whatsapp_number: form.whatsapp_number ? cleanPhone(form.whatsapp_number) : null,
        upi_id: form.upi_id.trim() || null, plan_code: "free",
      }).select("*").single();
      if (error) throw error;
      onCreated(data as Shop);
    } catch (error) {
      if (uploadedPath) await supabase.storage.from("shop-logos").remove([uploadedPath]);
      setNotice(error instanceof Error ? error.message : "Shop registration failed. Please try again.");
    } finally { setBusy(false); }
  }

  return <><section className="smartqr-hero">
    <span className="smartqr-eyebrow">FREE DIGITAL SHOP PROFILE</span>
    <h1>Give your shop a smart digital identity.</h1>
    <p>Register once, add your shop details and share one QR code with customers. Your shop link stays stable when you update your profile.</p>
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
      <div className="smartqr-card-heading"><span className="smartqr-step">02</span><div><h2>Shop logo <b className="required-mark">*</b></h2><p>Mandatory · JPG, PNG or WebP · Maximum 2 MB</p></div></div>
      <label className="smartqr-upload"><input type="file" accept="image/jpeg,image/png,image/webp" required onChange={e=>setFile(e.target.files?.[0] ?? null)}/><span><Upload size={20}/> {file ? file.name : "Choose your shop logo"}</span></label>
      {preview && <div className="smartqr-logo-preview"><img src={preview} alt="Shop logo preview"/><span>Logo preview</span></div>}
      <div className="smartqr-card-heading"><span className="smartqr-step">03</span><div><h2>Customer contact &amp; links</h2><p>Only details you provide are shown publicly.</p></div></div>
      <div className="smartqr-two-col">
        <label>WhatsApp number<input type="tel" value={form.whatsapp_number} onChange={e=>set("whatsapp_number",e.target.value)} placeholder="91XXXXXXXXXX"/></label>
        <label>UPI ID<input value={form.upi_id} onChange={e=>set("upi_id",e.target.value)} placeholder="name@bank"/></label>
      </div>
      <label>Facebook profile/page URL<input type="url" value={form.facebook_url} onChange={e=>set("facebook_url",e.target.value)} placeholder="https://facebook.com/yourshop"/></label>
      <label>Instagram profile URL<input type="url" value={form.instagram_url} onChange={e=>set("instagram_url",e.target.value)} placeholder="https://instagram.com/yourshop"/></label>
      <label className="smartqr-consent"><input type="checkbox" required/><span>I confirm that I own or am authorised to represent this shop, and I agree that the details and logo I submit will be displayed on my public shop page.</span></label>
      {notice && <div className="smartqr-notice" role="alert">{notice}</div>}
      <button className="smartqr-primary" type="submit" disabled={busy || !file}>{busy ? <LoaderCircle className="spin" size={17}/> : <Check size={17}/>} Create my shop QR</button>
    </form>
  </section><aside className="smartqr-side-card"><span className="smartqr-side-icon"><QrCode size={24}/></span><h3>What you get</h3><ul><li>Public digital shop profile</li><li>Shop logo and contact buttons</li><li>WhatsApp, Facebook and Instagram links</li><li>UPI payment link (payment is not verified by QR)</li><li>Two branded QR download styles</li><li>One shop registration per account</li></ul><p className="smartqr-privacy-note">Your shop starts on the Free plan. No paid plan or payment is required to register.</p></aside></div></>;
}

function QRPreview({ shop, planCode }: { shop: Shop; planCode: string }) {
  const hasPremiumQr = planCode !== "free";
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
      <div className="smartqr-qr-preview smartqr-qr-centred"><img src={image} alt={`QR code for ${shop.shop_name}`}/><img className="smartqr-qr-logo" src={logoUrl(shop.logo_path)} alt="Shop logo"/></div>
      <div className="smartqr-resource-actions">
        <a className="smartqr-outline" href={image} target="_blank" rel="noreferrer"><ExternalLink size={15}/> Open PNG</a>
        {hasPremiumQr && <a className="smartqr-outline" href={vectorImage} target="_blank" rel="noreferrer"><ExternalLink size={15}/> Open SVG</a>}
      </div>
    </article>
    {hasPremiumQr && <article className="smartqr-form-card"><h2>Premium branded QR</h2><p>Branded QR artwork with your shop name and clear scan instruction.</p>
      <div className="smartqr-premium-qr"><div><img src={image} alt={`Premium QR code for ${shop.shop_name}`}/></div><b>{shop.shop_name}</b><small>SCAN TO VIEW OUR SHOP</small></div>
      <div className="smartqr-resource-actions">
        <a className="smartqr-outline" href={image} target="_blank" rel="noreferrer"><ExternalLink size={15}/> Open PNG</a>
        <a className="smartqr-outline" href={vectorImage} target="_blank" rel="noreferrer"><ExternalLink size={15}/> Open SVG</a>
      </div>
    </article>}
    <div className="smartqr-form-card smartqr-link-card"><h3>Your permanent shop link</h3><code>{url}</code><div className="smartqr-resource-actions">
      <button className="smartqr-outline" type="button" onClick={copy}><Copy size={15}/>{copied ? "Copied" : "Copy link"}</button>
      <a className="smartqr-outline" href={image} target="_blank" rel="noreferrer"><Download size={15}/> Open / save QR PNG</a>
      {hasPremiumQr && <><a className="smartqr-outline" href={vectorImage} target="_blank" rel="noreferrer"><Download size={15}/> Open vector SVG</a>
      <button className="smartqr-outline" type="button" onClick={()=>window.print()}><Download size={15}/> Print A4 / Save PDF</button></>}
      {!hasPremiumQr && <p className="smartqr-privacy-note">Upgrade to Basic or above to unlock the premium QR design, SVG and A4 print layout.</p>}
    </div></div>
    <section className="smartqr-print-sheet" aria-label="A4 shop QR print sheet">
      <header><span>BABA'S SMART SHOP QR</span><small>YOUR TRUST, OUR SERVICE.</small></header>
      <div className="smartqr-print-brand"><img src={logoUrl(shop.logo_path)} alt="Shop logo"/><div><h1>{shop.shop_name}</h1><p>{shop.category}</p></div></div>
      <div className="smartqr-print-code"><img src={image} alt="Scan to open the digital shop profile"/><img className="smartqr-print-logo" src={logoUrl(shop.logo_path)} alt="Shop logo"/></div>
      <h2>SCAN TO VIEW OUR SHOP</h2>
      <p>Contact · Directions · Social links · UPI</p>
      <code>{url}</code>
      <footer>Powered by BABA'S CYBER CAFE · Srinagar, Jammu &amp; Kashmir</footer>
    </section>
  </section>;
}

type ShopAnalytics = { total: number; today: number; daily: { date: string; visits: number }[] };

function AnalyticsPanel({ shopId, planCode }: { shopId: string; planCode: string }) {
  const [analytics, setAnalytics] = useState<ShopAnalytics | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    if (!supabase || !["starter","pro","business"].includes(planCode)) return;
    let live = true;
    void supabase.rpc("get_shop_scan_analytics", { p_shop_id: shopId, p_days: planCode === "starter" ? 30 : 365 }).then(({ data, error }) => {
      if (!live) return;
      if (error || !data || (data as {entitled?:boolean}).entitled !== true || !Array.isArray((data as ShopAnalytics).daily)) {
        setUnavailable(true);
        return;
      }
      setAnalytics(data as ShopAnalytics);
      setUnavailable(false);
    });
    return () => { live = false; };
  }, [shopId, planCode]);
  const maxVisits = Math.max(1, ...(analytics?.daily.map(day => day.visits) ?? [0]));
  return <section className="smartqr-form-card smartqr-analytics">
    <div className="smartqr-card-heading"><span className="smartqr-step"><QrCode size={18}/></span><div><h2>Shop scan analytics</h2><p>{planCode === "starter" ? "Last 30 days" : "Last 12 months"} · India time</p></div></div>
    {!["starter","pro","business"].includes(planCode) ? <p className="smartqr-privacy-note">Scan analytics are included from the Starter plan (₹499/year). Upgrade to unlock privacy-friendly scan reports.</p>
      : unavailable ? <p className="smartqr-privacy-note">Scan analytics are temporarily unavailable. Please refresh later.</p>
      : !analytics ? <p className="smartqr-privacy-note">Loading scan activity…</p>
      : <>
        <div className="smartqr-analytics-totals"><div><small>Estimated visits</small><b>{analytics.total.toLocaleString("en-IN")}</b></div><div><small>Today</small><b>{analytics.today.toLocaleString("en-IN")}</b></div></div>
        <div className="smartqr-chart" role="img" aria-label={`${planCode === "starter" ? "Daily" : "Monthly"} estimated unique IP visits for the ${planCode === "starter" ? "last 30 days" : "last 12 months"}`}>
          {analytics.daily.map(day=><div className="smartqr-chart-column" key={day.date} title={`${day.date}: ${day.visits} visits`}><span style={{height:`${Math.max(3,day.visits/maxVisits*100)}%`}}/><small>{planCode === "starter" ? day.date.slice(8) : day.date.slice(2,7)}</small></div>)}
        </div>
        <p className="smartqr-privacy-note">Approximate unique IP addresses per day. Raw IP addresses are not stored; shared networks and changing IPs can affect counts.</p>
      </>}
  </section>;
}

function Dashboard({ shop, onShopUpdated }: { shop: Shop; onShopUpdated: (shop: Shop) => void }) {
  const [effectivePlan, setEffectivePlan] = useState("free");
  const [editing, setEditing] = useState(false);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const logoPreview = useMemo(() => logoFile ? URL.createObjectURL(logoFile) : "", [logoFile]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => () => { if (logoPreview) URL.revokeObjectURL(logoPreview); }, [logoPreview]);
  const [form, setForm] = useState<ShopForm>({
    shop_name:shop.shop_name, owner_name:shop.owner_name, phone:shop.phone, email:shop.email ?? "",
    category:shop.category, description:shop.description, address:shop.address,
    facebook_url:shop.facebook_url ?? "", instagram_url:shop.instagram_url ?? "",
    whatsapp_number:shop.whatsapp_number ?? "", upi_id:shop.upi_id ?? "",
  });
  const url = shopUrl(shop.slug);
  useEffect(() => {
    let live = true;
    void Promise.resolve().then(async () => {
      if (!supabase) return;
      const { data } = await supabase.rpc("get_shop_entitlement", { p_shop_id: shop.id });
      if (live && data?.plan_code) setEffectivePlan(data.plan_code);
    });
    return () => { live = false; };
  }, [shop.id]);
  async function save(event: FormEvent) {
    event.preventDefault(); if (!supabase) return;
    if (!/^\+?[0-9]{10,15}$/.test(form.phone.replace(/[\s()-]/g,""))) return setNotice("Enter a valid business phone number.");
    if (form.whatsapp_number && !/^[0-9]{10,15}$/.test(cleanPhone(form.whatsapp_number))) return setNotice("WhatsApp number must contain 10–15 digits.");
    if (form.upi_id && !/^[A-Za-z0-9._-]{2,100}@[A-Za-z0-9.-]{2,50}$/.test(form.upi_id)) return setNotice("Enter a valid UPI ID, or leave it blank.");
    if (!validHttpUrl(form.facebook_url) || !validHttpUrl(form.instagram_url)) return setNotice("Enter valid social links.");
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
        instagram_url:form.instagram_url.trim() || null, whatsapp_number:form.whatsapp_number ? cleanPhone(form.whatsapp_number) : null,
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
    <div className="smartqr-status-row"><span>Plan: <b>{effectivePlan}</b></span><span>Status: <b className="smartqr-status status-approved">{shop.status}</b></span><span>Public profile: <b>{shop.is_published && shop.public_display_consent ? "Published" : "Hidden"}</b></span><span>Logo: <b>Required ✓</b></span></div>
    <div className="smartqr-metrics"><div><small>Shop ID</small><b>{shop.id.slice(0,8).toUpperCase()}</b></div><div><small>Plan</small><b>{effectivePlan.toUpperCase()}</b></div><div><small>QR styles</small><b>{effectivePlan === "free" ? "01" : "02"}</b></div><div><small>Shop status</small><b>Active</b></div></div>
    <SmartShopPlans shopId={shop.id} planCode={shop.plan_code} planExpiresAt={shop.plan_expires_at} serviceExpiresAt={shop.service_addon_expires_at} onEntitlementChange={setEffectivePlan}/><AnalyticsPanel shopId={shop.id} planCode={effectivePlan}/><div className="smartqr-dashboard-grid"><section className="smartqr-form-card"><div className="smartqr-card-heading"><span className="smartqr-step"><Store size={18}/></span><div><h2>Shop profile</h2><p>Your customer-facing details.</p></div></div>
      <div className="smartqr-profile-row"><img src={logoUrl(shop.logo_path)} alt="Shop logo"/><div><b>{shop.shop_name}</b><small>{shop.category} · {shop.owner_name}</small><a href={url} target="_blank" rel="noreferrer">View public profile <ArrowUpRight size={13}/></a></div></div>
      <div className="smartqr-profile-facts"><p><Phone size={15}/> {shop.phone}</p>{shop.address && <p><MapPin size={15}/> {shop.address}</p>}{shop.whatsapp_number && <p><MessageCircle size={15}/> {shop.whatsapp_number}</p>}</div>
      <button className="smartqr-primary" onClick={()=>{setEditing(v=>!v);setNotice("");}}>{editing ? "Close editor" : "Edit shop details"}</button>
      <button className="smartqr-outline smartqr-consent-toggle" type="button" disabled={busy} onClick={()=>void setPublicConsent(!shop.public_display_consent)}>{busy ? "Updating…" : shop.public_display_consent ? "Hide public profile" : "Re-enable public profile"}</button>
      {notice && !editing && <div className="smartqr-notice" role="status">{notice}</div>}
      {editing && <form className="smartqr-form smartqr-inline-form" onSubmit={save}>
        <label>Replace shop logo · JPG/PNG/WebP · Max 2 MB<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setLogoFile(e.target.files?.[0] ?? null)}/></label>
        {logoPreview && <div className="smartqr-logo-preview"><img src={logoPreview} alt="New shop logo preview"/><span>New logo preview</span></div>}
        {(["shop_name","owner_name","phone","email","category","address","description","whatsapp_number","upi_id","facebook_url","instagram_url"] as (keyof ShopForm)[]).map(key=><label key={key}>{key.replace(/_/g," ").replace(/^./,c=>c.toUpperCase())}<input value={form[key]} onChange={e=>setForm(old=>({...old,[key]:e.target.value}))}/></label>)}
        {notice && <div className="smartqr-notice" role="status">{notice}</div>}<button className="smartqr-primary" disabled={busy}>{busy ? "Saving…" : <><Save size={16}/> Save changes</>}</button>
      </form>}
    </section><aside className="smartqr-side-card"><span className="smartqr-side-icon"><ShieldCheck size={24}/></span><h3>Account &amp; security</h3><ul><li>One shop linked to this account</li><li>Shop ID and QR link remain stable</li><li>Public details are editable anytime</li><li>Plan and publication status are protected</li></ul><p className="smartqr-privacy-note">Need help? Contact support@babacybercafe.in</p></aside></div>
    <QRPreview shop={shop} planCode={effectivePlan}/>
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
    void supabase.rpc("get_public_shop_profile", { p_slug: slug }).then(({data,error}) => {
      if (!live) return;
      setResult({slug, shop: !error && data ? data as PublicShopProfile : null, loading: false});
    });
    return () => { live = false; };
  }, [slug]);
  useEffect(() => {
    if (!supabase) return;
    void supabase.functions.invoke("shop-scan", { body: { slug, source } });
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
      {shop.instagram_url && <a className="smartqr-social-link" href={shop.instagram_url} target="_blank" rel="noreferrer"><Instagram size={15}/> Instagram</a>}</div>
    {upi && <small>UPI opens your payment app. This QR profile does not verify or confirm a payment.</small>}<small>Digital shop profile · BABA'S SMART SHOP QR</small>
  </article></Shell>;
}

export default function SmartShopQR() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { userId, loading } = useShopSession();
  const [shopResult, setShopResult] = useState<{ userId: string; shop: Shop | null } | null>(null);
  useEffect(() => {
    if (!userId || !supabase) return;
    let live = true;
    void supabase.from("shop_profiles").select("*").eq("owner_id",userId).maybeSingle().then(({data})=>{
      if (live) setShopResult({userId, shop:data as Shop | null});
    });
    return ()=>{live=false;};
  },[userId]);
  if (slug) return <PublicShop slug={slug}/>;
  const shop = userId && shopResult?.userId === userId ? shopResult.shop : null;
  const checking = Boolean(userId && (!shopResult || shopResult.userId !== userId));
  if (loading || checking) return <Shell><div className="smartqr-empty">Loading your secure shop workspace…</div></Shell>;
  if (isPreviewHost) return <Shell><div className="smartqr-empty"><h2>Preview environment</h2><p>Shop registration and sign-in are disabled here to protect live customer accounts. Use this preview to inspect the interface only.</p></div></Shell>;
  return <Shell>{!supabase ? <div className="smartqr-empty">Secure account service is unavailable. Please contact BABA'S CYBER CAFE.</div>
    : !userId ? <AuthPanel onDone={()=>{}}/>
    : shop ? <Dashboard shop={shop} onShopUpdated={updated=>setShopResult({userId,shop:updated})}/>
    : <Registration userId={userId} onCreated={created=>{setShopResult({userId,shop:created});navigate("/smart-shop-qr",{replace:true});}}/>}</Shell>;
}


export function SmartShopQRAdmin() {
  const { userId, loading } = useShopSession();
  const [rows, setRows] = useState<Shop[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [denied, setDenied] = useState(false);
  const [isOwner, setIsOwner] = useState(false);
  const load = useCallback(async () => {
    if (!supabase || !userId) return;
    const { data: role, error: roleError } = await supabase.from("user_roles").select("role").eq("user_id", userId).eq("role", "owner").maybeSingle();
    if (roleError || !role) {
      setBusy(false); setDenied(true); setIsOwner(false);
      setNotice("Owner access is required to manage shop listings."); return;
    }
    setBusy(true); setNotice(""); setDenied(false); setIsOwner(true);
    const { data, error } = await supabase.from("shop_profiles").select("*").order("created_at", {ascending:false});
    setBusy(false);
    if (error) { setDenied(true); setNotice("Could not load shop listings. Check the database policies."); return; }
    setRows((data ?? []) as Shop[]);
  }, [userId]);
  useEffect(()=>{ void Promise.resolve().then(load); },[load]);
  async function setModeration(shop: Shop, patch: Partial<Shop>) {
    if (!supabase) return;
    setBusy(true); setNotice("");
    const {data,error}=await supabase.from("shop_profiles").update(patch).eq("id",shop.id).select("*").single();
    setBusy(false);
    if(error){setNotice(error.message);return;}
    setRows(old=>old.map(item=>item.id===shop.id?data as Shop:item));
    setNotice(`${shop.shop_name} updated.`);
  }
  const filtered = useMemo(()=>rows.filter(shop=>[shop.shop_name,shop.owner_name,shop.phone,shop.slug,shop.category].join(" ").toLowerCase().includes(query.toLowerCase())),[rows,query]);
  if(isPreviewHost) return <Shell><div className="smartqr-empty">Preview environment: administrator sign-in and moderation are disabled.</div></Shell>;
  if(loading) return <Shell><div className="smartqr-empty">Checking administrator session…</div></Shell>;
  if(!userId) return <Shell><AuthPanel onDone={()=>void load()}/></Shell>;
  return <Shell><div className="smartqr-dashboard-head"><div><span className="smartqr-eyebrow">ADMINISTRATION</span><h1>Smart Shop QR operations</h1><p>Review shop profiles and manage publication status.</p></div><button className="smartqr-outline" onClick={()=>void supabase?.auth.signOut()}><LogOut size={15}/> Sign out</button></div>
    <div className="smartqr-admin-stats"><div><small>Total shops</small><b>{rows.length}</b></div><div><small>Active</small><b>{rows.filter(x=>x.status==="active").length}</b></div><div><small>Suspended</small><b>{rows.filter(x=>x.status==="suspended").length}</b></div><div><small>Published</small><b>{rows.filter(x=>x.is_published).length}</b></div></div>
    <div className="smartqr-admin-toolbar"><input aria-label="Search shops" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search shop, owner, phone or ID…"/><span>{filtered.length} results</span><button className="smartqr-outline" onClick={()=>void load()} disabled={busy}>Refresh</button></div>
    {notice && <div className="smartqr-notice" role="status">{notice}</div>}
    {denied || !isOwner ? <div className="smartqr-empty">Administrator access is required. Sign in with the portal owner account.</div> :
    <div className="smartqr-table-wrap"><table><thead><tr><th>Shop</th><th>Owner</th><th>Plan</th><th>Status</th><th>Visibility</th><th>Actions</th></tr></thead><tbody>
      {filtered.map(shop=><tr key={shop.id}><td><b>{shop.shop_name}</b><small>{shop.slug}</small></td><td>{shop.owner_name}<small>{shop.phone}</small></td><td>{shop.plan_code}</td><td><span className={`smartqr-status status-${shop.status}`}>{shop.status}</span></td><td>{shop.is_published?"Published":"Hidden"}</td><td><div className="smartqr-admin-actions">
        <button className="smartqr-small-button" disabled={busy} onClick={()=>void setModeration(shop,{status:shop.status==="suspended"?"active":"suspended"})}>{shop.status==="suspended"?"Reactivate":"Suspend"}</button>
        <button className="smartqr-small-button" disabled={busy} onClick={()=>void setModeration(shop,{is_published:!shop.is_published})}>{shop.is_published?"Hide":"Publish"}</button>
        <a className="smartqr-small-button" href={shopUrl(shop.slug)} target="_blank" rel="noreferrer">View</a>
      </div></td></tr>)}
      {!filtered.length && <tr><td colSpan={6} className="smartqr-empty">No shops found.</td></tr>}
    </tbody></table></div>}
  </Shell>;
}
