import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Activity, LogOut, ShieldCheck, Wrench, BookOpen, AlertTriangle } from "lucide-react";
import { supabase } from "../lib/supabase";
import "./ApiControlPortal.css";

type OperatorProfile = { access_role: "api_admin" | "developer" | "support_operator"; is_active: boolean };

export default function ApiControlPortal() {
  const navigate = useNavigate();
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [profile, setProfile] = useState<OperatorProfile | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    async function check() {
      if (!supabase) { if (alive) { setError("Secure sign-in is not configured."); setChecking(false); } return; }
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { if (alive) setChecking(false); return; }
      const { data, error: roleError } = await supabase.from("api_technical_users").select("access_role,is_active").eq("user_id", session.user.id).maybeSingle();
      if (!alive) return;
      if (roleError || !data?.is_active) { await supabase.auth.signOut(); setError("This account is not authorised for the API Control Portal. Contact the owner."); }
      else setProfile(data as OperatorProfile);
      setChecking(false);
    }
    void check();
    return () => { alive = false; };
  }, []);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      if (!supabase) throw new Error("Secure sign-in is not configured.");
      const { data, error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (signInError || !data.user) throw new Error(signInError?.message ?? "Sign-in failed.");
      const { data: access, error: accessError } = await supabase.from("api_technical_users").select("access_role,is_active").eq("user_id", data.user.id).maybeSingle();
      if (accessError || !access?.is_active) { await supabase.auth.signOut(); throw new Error("This account has no active API operator permission. Contact the owner."); }
      setProfile(access as OperatorProfile);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Sign-in failed."); }
    finally { setBusy(false); }
  }

  async function signOut() { if (supabase) await supabase.auth.signOut(); setProfile(null); navigate("/api-control/login"); }

  if (checking) return <main className="api-control-shell"><p>Verifying technical access…</p></main>;
  if (!profile) return <main className="api-control-shell"><section className="api-control-login"><div className="api-control-mark"><ShieldCheck size={28}/></div><span> BABA'S CYBER CAFE · SECURE IT ACCESS</span><h1>API Control Portal</h1><p>Sign in with an invitation created by the owner.</p>{error && <div className="api-control-error" role="alert">{error}</div>}<form onSubmit={signIn}><label>Email address<input type="email" required autoComplete="username" value={email} onChange={event => setEmail(event.target.value)}/></label><label>Password<input type="password" required autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)}/></label><button disabled={busy}>{busy ? "Signing in…" : "Secure login"}</button></form><Link to="/admin/login">Owner login</Link></section></main>;

  const roleName = profile.access_role === "api_admin" ? "API Administrator" : profile.access_role === "developer" ? "Developer" : "Support Operator";
  return <main className="api-control-shell"><header className="api-control-header"><div><ShieldCheck/><b>BABA'S CYBER CAFE <small>API CONTROL</small></b></div><button onClick={() => void signOut()}><LogOut size={15}/> Sign out</button></header><section className="api-control-welcome"><span>TECHNICAL WORKSPACE</span><h1>Welcome to API Operations</h1><p>Signed in as {roleName}. Your access is controlled by the account owner.</p></section><section className="api-control-grid"><article><Activity/><h2>API monitoring</h2><p>Health and request monitoring will be connected to the approved operations endpoints.</p></article><article><Wrench/><h2>Diagnostics & repair</h2><p>Configuration checks and safe test tools are reserved for the technical workspace.</p></article><article><BookOpen/><h2>API documentation</h2><p>Use the approved provider documentation and endpoint contracts before changing production settings.</p></article></section><div className="api-control-notice"><AlertTriangle size={17}/><p>Production changes are not available from this account until the owner grants the required permissions. Customer payments and order statuses cannot be edited here.</p></div></main>;
}
