import { useCallback, useEffect, useState, type FormEvent } from "react";
import "./ApiTechnicalAccounts.css";
import { UserPlus, RefreshCw, ShieldCheck, UserX, Mail } from "lucide-react";
import { supabase } from "../lib/supabase";
import { Link } from "react-router-dom";

type Operator = { user_id: string; email: string | null; access_role: "api_admin" | "developer" | "support_operator"; is_active: boolean; created_at: string };

export default function ApiTechnicalAccounts() {
  const [email, setEmail] = useState("");
  const [items, setItems] = useState<Operator[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const call = useCallback(async (action: string, payload: Record<string, unknown> = {}) => {
    if (!supabase) throw new Error("Supabase is not configured.");
    const { data, error: invokeError } = await supabase.functions.invoke("api-technical-accounts", { body: { action, ...payload } });
    if (invokeError) {
      const context = (invokeError as Error & { context?: Response }).context;
      if (context instanceof Response) {
        try {
          const body = await context.clone().json() as { error?: string; code?: string };
          if (body.error) throw new Error(body.code ? body.error + " (" + body.code + ")" : body.error);
        } catch (reason) {
          if (reason instanceof Error && reason.message !== "Unexpected end of JSON input") throw reason;
        }
      }
      throw new Error(invokeError.message + ". Please retry; if it continues, check the detailed error below in Supabase logs.");
    }
    if (data?.error) throw new Error(data.code ? data.error + " (" + data.code + ")" : data.error);
    return data;
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try { const data = await call("list"); setItems(data.items ?? []); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load technical accounts."); }
    finally { setLoading(false); }
  }, [call]);

  useEffect(() => { const task = Promise.resolve().then(() => refresh()); void task; }, [refresh]);

  async function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const data = await call("invite", { email: email.trim().toLowerCase() });
      setNotice(data.message ?? "Invitation sent. The operator must use the email invitation to set a password.");
      setEmail(""); await refresh();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Invitation failed."); }
    finally { setBusy(false); }
  }

  async function toggle(item: Operator) {
    if (!window.confirm((item.is_active ? "Suspend " : "Reactivate ") + (item.email ?? "this account") + "?")) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await call("set_active", { user_id: item.user_id, is_active: !item.is_active });
      setNotice("Account access updated. Existing sessions may remain valid until their access token expires; ask the operator to sign out.");
      await refresh();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Account could not be updated."); }
    finally { setBusy(false); }
  }

  return <section className="api-accounts" aria-labelledby="api-accounts-title">
    <div className="api-accounts-heading"><div><span className="ia-eyebrow">OWNER ADMINISTRATION</span><h2 id="api-accounts-title">API operator accounts</h2><p>Create one unified technical operator login with access to API operations.</p></div><div className="api-account-heading-actions"><Link className="ia-button ia-button-muted" to="/api-control/login">Open operator login</Link><button className="ia-button ia-button-muted" type="button" onClick={() => void refresh()} disabled={loading}><RefreshCw size={14}/> Refresh</button></div></div>
    {error && <p className="ia-alert ia-error" role="alert">{error}</p>}
    {notice && <p className="ia-alert ia-success" role="status">{notice}</p>}
    <form className="api-account-form api-account-form-single" onSubmit={createAccount}>
      <label>Operator email<input type="email" required maxLength={254} autoComplete="off" value={email} onChange={event => setEmail(event.target.value)} placeholder="operator@example.com"/></label>
      <button className="ia-button" type="submit" disabled={busy || !email.trim()}><UserPlus size={15}/>{busy ? "Creating…" : "Create API operator & send invitation"}</button>
    </form>
    <p className="api-account-note"><ShieldCheck size={15}/> One account type: API Operator. It is the unified account for API administration, development and support. Private invitation only; the operator sets their own password by email.</p>
    <div className="api-account-list"><div className="api-account-list-head"><b>Registered API operators</b><span>{items.length} accounts</span></div>
      {loading ? <p className="api-account-empty">Loading accounts…</p> : items.length === 0 ? <p className="api-account-empty">No API operator accounts yet.</p> : items.map(item => <div className="api-account-row" key={item.user_id}>
        <div className="api-account-avatar"><Mail size={16}/></div><div className="api-account-meta"><b>{item.email ?? "Invited operator"}</b><small>API Operator · {item.is_active ? "Active" : "Suspended"}</small></div>
        <span className={item.is_active ? "api-account-status active" : "api-account-status"}>{item.is_active ? "Active" : "Suspended"}</span>
        <button className="api-account-action" type="button" onClick={() => void toggle(item)} disabled={busy}><UserX size={14}/>{item.is_active ? "Suspend" : "Reactivate"}</button>
      </div>)}
    </div>
  </section>;
}
