import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Check, Copy, KeyRound, Laptop, LockKeyhole, RefreshCw, Wifi } from "lucide-react";
import { supabase } from "../lib/supabase";
import "./PrintAgentSetup.css";

type Device = { id: string; device_name: string; is_active: boolean; last_seen_at: string | null; last_error: string | null; created_at: string };
const projectUrl = String(import.meta.env.VITE_SUPABASE_URL ?? "").replace(/\/+$/, "");
const publishableKey = String(import.meta.env.VITE_SUPABASE_ANON_KEY ?? "");

function toHex(buffer: ArrayBuffer) {
  return Array.from(new Uint8Array(buffer), value => value.toString(16).padStart(2, "0")).join("");
}
function newToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), value => value.toString(16).padStart(2, "0")).join("");
}

export default function PrintAgentSetup() {
  const [access, setAccess] = useState<"checking" | "owner" | "signed-out" | "denied" | "unavailable">("checking");
  const [devices, setDevices] = useState<Device[]>([]);
  const [deviceName, setDeviceName] = useState("BABA-PRINT-01");
  const [secret, setSecret] = useState("");
  const [notice, setNotice] = useState("Checking owner access…");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState("");

  const load = useCallback(async () => {
    if (!supabase) throw new Error("Supabase is not configured.");
    const { data, error } = await supabase.from("print_agent_devices").select("id,device_name,is_active,last_seen_at,last_error,created_at").order("created_at", { ascending: false });
    if (error) throw error;
    setDevices((data ?? []) as Device[]);
  }, []);

  useEffect(() => {
    let active = true;
    if (!supabase) {
      setAccess("unavailable");
      setNotice("Secure backend is not configured.");
      return () => { active = false; };
    }
    void supabase.auth.getSession().then(async ({ data, error }) => {
      if (error) throw error;
      if (!data.session?.user) {
        if (active) { setAccess("signed-out"); setNotice("Sign in with the owner account to configure the print agent."); }
        return;
      }
      const { data: role, error: roleError } = await supabase!.from("user_roles").select("role").eq("user_id", data.session.user.id).eq("role", "owner").maybeSingle();
      if (roleError) throw roleError;
      if (!active) return;
      if (role?.role !== "owner") {
        setAccess("denied");
        setNotice("This account does not have owner privileges.");
        return;
      }
      setAccess("owner");
      await load();
      setNotice("Owner access verified. Existing print agent registrations loaded.");
    }).catch(error => {
      if (active) { setAccess("unavailable"); setNotice(error instanceof Error ? error.message : "Could not verify owner access."); }
    });
    return () => { active = false; };
  }, [load]);

  async function register() {
    if (!supabase || access !== "owner") return;
    const cleanName = deviceName.trim();
    if (!cleanName || cleanName.length > 100) { setNotice("Enter a device name between 1 and 100 characters."); return; }
    setBusy(true);
    setSecret("");
    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) throw new Error("Owner session expired. Sign in again.");
      const token = newToken();
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
      const { error } = await supabase.from("print_agent_devices").insert({
        device_name: cleanName,
        token_hash: toHex(digest),
        created_by: userData.user.id,
        is_active: true,
      });
      if (error) throw error;
      setSecret(token);
      await load();
      setNotice("Agent registered. Copy the token now; it is displayed only once and cannot be recovered.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not register this print agent.");
    } finally {
      setBusy(false);
    }
  }

  async function deactivate(device: Device) {
    if (!supabase || !window.confirm("Deactivate " + device.device_name + "? Its Windows agent will no longer be able to claim print jobs.")) return;
    setBusy(true);
    try {
      const { error } = await supabase.from("print_agent_devices").update({ is_active: false }).eq("id", device.id);
      if (error) throw error;
      await load();
      setNotice(device.device_name + " has been deactivated.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not deactivate device.");
    } finally {
      setBusy(false);
    }
  }

  async function copy(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      window.setTimeout(() => setCopied(""), 1800);
    } catch {
      setNotice("Clipboard access was blocked. Select and copy the value manually.");
    }
  }

  if (access !== "owner") return <main className="print-agent-page"><section className="print-agent-card"><LockKeyhole/><h1>Windows print agent setup</h1><p>{notice}</p>{access === "signed-out" && <a href="/admin/login">Go to owner login</a>}<p><a href="/print/admin">Return to print command centre</a></p></section></main>;

  return <main className="print-agent-page">
    <section className="print-agent-shell">
      <header className="print-agent-card print-agent-hero">
        <div className="print-agent-kicker"><Laptop size={20}/> BABA'S CYBER CAFE · PRINT OPERATIONS</div>
        <h1>Windows print agent</h1>
        <p>Register the Windows 11 laptop connected by USB to Brother DCP-T226. The agent polls securely for paid QR print jobs and submits PDF jobs to the Windows print spooler.</p>
        <div className="print-agent-links"><a href="/print/qr">Customer QR poster</a><a href="/print/admin">Print command centre</a></div>
      </header>

      <section className="print-agent-card">
        <h2><KeyRound size={19}/> Register this laptop</h2>
        <label className="print-agent-label">Device name<input value={deviceName} onChange={event => setDeviceName(event.target.value)} maxLength={100}/></label>
        <button className="print-agent-primary" type="button" onClick={() => void register()} disabled={busy}>{busy ? "Registering…" : "Register Windows laptop & generate token"}</button>
        {secret && <div className="print-agent-secret"><b>Copy this device token now — it will not be shown again.</b><code>{secret}</code><button type="button" onClick={() => void copy("token", secret)}>{copied === "token" ? <Check size={15}/> : <Copy size={15}/>} Copy device token</button></div>}
        <div className="print-agent-config">
          <div><small>SUPABASE PROJECT URL</small><code>{projectUrl || "Not configured in this build"}</code><button type="button" onClick={() => void copy("url", projectUrl)}>{copied === "url" ? "Copied" : "Copy URL"}</button></div>
          <div><small>PUBLIC ANON / PUBLISHABLE KEY</small><code>{publishableKey ? publishableKey.slice(0, 16) + "…" : "Not configured in this build"}</code><button type="button" onClick={() => void copy("key", publishableKey)}>{copied === "key" ? "Copied" : "Copy public key"}</button></div>
        </div>
      </section>

      <section className="print-agent-card">
        <h2>Install on Windows 11</h2>
        <ol>
          <li>Install <a href="https://www.sumatrapdfreader.org/download-free-pdf-viewer" target="_blank" rel="noreferrer">SumatraPDF</a> on the laptop.</li>
          <li>Download the <a href="https://github.com/cybercafe90/cybercafe12/tree/feature/qr-customer-printing/tools/windows-print-agent" target="_blank" rel="noreferrer">BABA print-agent scripts</a> from the feature branch.</li>
          <li>Open PowerShell in the downloaded folder and run <code>.\Configure-Agent.ps1</code>. Enter the project URL, public key and one-time device token above.</li>
          <li>Run <code>.\Start-Agent.ps1</code>. Keep this laptop awake, online and connected to Brother DCP-T226 by USB.</li>
          <li>Submit a low-cost test job from a phone and verify the Windows queue before enabling unattended operation.</li>
        </ol>
        <p className="print-agent-warning"><AlertCircle size={17}/> Automatic printing is limited to paid single-sided jobs. Manual-duplex jobs remain in the owner queue. A successful spooler submission is not proof that paper physically came out; staff must inspect pages and confirm collection.</p>
      </section>

      <section className="print-agent-card">
        <div className="print-agent-devices-heading"><h2>Registered print devices</h2><button type="button" onClick={() => void load().catch(error => setNotice(error.message))} disabled={busy}><RefreshCw size={14}/> Refresh</button></div>
        {devices.length ? devices.map(device => <div className="print-agent-device" key={device.id}><div><b>{device.device_name}</b><small>{device.is_active ? "Active" : "Deactivated"} · Last seen: {device.last_seen_at ? new Date(device.last_seen_at).toLocaleString("en-IN") : "Not connected yet"}{device.last_error ? " · " + device.last_error : ""}</small></div>{device.is_active && <button type="button" onClick={() => void deactivate(device)} disabled={busy}>Deactivate</button>}</div>) : <p className="print-agent-muted">No Windows agents registered yet.</p>}
      </section>
      <p className="print-agent-notice" role="status"><Wifi size={15}/>{notice}</p>
      <p className="print-agent-footnote">Security: device tokens are shown once and stored as SHA-256 hashes in the database. The Windows setup script stores the token encrypted with Windows DPAPI for the current Windows user. Never share the token or service-role key.</p>
    </section>
  </main>;
}
