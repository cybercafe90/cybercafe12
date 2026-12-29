import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.0";

function adminClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Print agent service is not configured.");
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

const jsonHeaders = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: jsonHeaders });
}
function hex(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, "0")).join("");
}
async function tokenHash(token: string) {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
}
function bearer(req: Request) {
  const value = req.headers.get("authorization") ?? "";
  const match = /^Bearer\s+([a-f0-9]{64})$/i.exec(value.trim());
  return match?.[1] ?? "";
}
function cleanMessage(value: string) {
  return Array.from(value, character => {
    const code = character.charCodeAt(0);
    return code < 32 || code === 127 ? " " : character;
  }).join("").slice(0, 300);
}
function uuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

Deno.serve(async req => {
  if (req.method !== "POST") return reply({ error: "Method not allowed." }, 405);
  const rawToken = bearer(req);
  if (!rawToken) return reply({ error: "Agent credentials are missing or invalid." }, 401);
  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > 4096) return reply({ error: "Request too large." }, 413);
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return reply({ error: "Invalid request." }, 400);
    body = parsed as Record<string, unknown>;
  } catch {
    return reply({ error: "Invalid JSON request." }, 400);
  }

  try {
    const admin = adminClient();
    const hash = await tokenHash(rawToken);
    const { data: device, error: deviceError } = await admin
      .from("print_agent_devices")
      .select("id,device_name,is_active")
      .eq("token_hash", hash)
      .eq("is_active", true)
      .maybeSingle();
    if (deviceError || !device) return reply({ error: "This print agent is not registered or has been deactivated." }, 401);

    const action = typeof body.action === "string" ? body.action : "";
    const now = new Date().toISOString();

    if (action === "claim") {
      await admin.from("print_agent_devices").update({ last_seen_at: now, last_error: null }).eq("id", device.id);
      const { data, error } = await admin.rpc("claim_print_job_for_agent", { p_agent_id: device.id });
      if (error) throw new Error("The print queue could not be claimed.");
      const job = Array.isArray(data) ? data[0] : data;
      if (!job) return reply({ job: null });
      const { data: signed, error: signedError } = await admin.storage.from("print-jobs").createSignedUrl(job.storage_path, 180);
      if (signedError || !signed?.signedUrl) {
        await admin.from("print_jobs").update({ status: "failed", error_message: "A temporary secure download link could not be created.", updated_at: now }).eq("id", job.id).eq("agent_id", device.id).eq("status", "printing");
        throw new Error("The PDF download link could not be created.");
      }
      await admin.from("print_job_events").insert({
        print_job_id: job.id,
        actor_type: "agent",
        actor_id: device.id,
        event_type: "windows_agent_claimed",
        details: { device_name: device.device_name },
      });
      return reply({
        job: {
          id: job.id,
          jobNumber: job.job_number,
          fileName: job.file_name,
          downloadUrl: signed.signedUrl,
          copies: job.copies,
          colorMode: job.color_mode,
          paperSize: job.paper_size,
          pageCount: job.page_count,
        },
      });
    }

    if (action === "complete" || action === "fail") {
      if (!uuid(body.jobId)) return reply({ error: "A valid job ID is required." }, 400);
      if (action === "complete") {
        const { data, error } = await admin.from("print_jobs").update({
          status: "sent_to_printer",
          spooler_submitted_at: now,
          updated_at: now,
          error_message: null,
        }).eq("id", body.jobId).eq("agent_id", device.id).eq("status", "printing").eq("payment_status", "paid").select("id,job_number").maybeSingle();
        if (error) throw new Error("Print completion could not be recorded.");
        if (!data) return reply({ error: "This job is no longer assigned to this agent." }, 409);
        await admin.from("print_job_events").insert({
          print_job_id: data.id,
          actor_type: "agent",
          actor_id: device.id,
          event_type: "windows_spooler_submitted",
          details: { device_name: device.device_name, printer: "Brother DCP-T226" },
        });
        await admin.from("print_agent_devices").update({ last_seen_at: now, last_error: null }).eq("id", device.id);
        return reply({ ok: true, jobNumber: data.job_number });
      }
      const reason = typeof body.message === "string" ? cleanMessage(body.message) : "Windows print agent reported a print failure.";
      const { data, error } = await admin.from("print_jobs").update({
        status: "failed",
        error_message: reason,
        updated_at: now,
      }).eq("id", body.jobId).eq("agent_id", device.id).eq("status", "printing").select("id,job_number").maybeSingle();
      if (error) throw new Error("Print failure could not be recorded.");
      if (!data) return reply({ error: "This job is no longer assigned to this agent." }, 409);
      await admin.from("print_job_events").insert({
        print_job_id: data.id,
        actor_type: "agent",
        actor_id: device.id,
        event_type: "windows_spooler_failed",
        details: { device_name: device.device_name, message: reason },
      });
      await admin.from("print_agent_devices").update({ last_seen_at: now, last_error: reason }).eq("id", device.id);
      return reply({ ok: true, jobNumber: data.job_number });
    }

    if (action === "heartbeat") {
      const message = typeof body.message === "string" ? cleanMessage(body.message) : null;
      const { error } = await admin.from("print_agent_devices").update({ last_seen_at: now, last_error: message }).eq("id", device.id);
      if (error) throw new Error("Agent heartbeat could not be saved.");
      return reply({ ok: true });
    }

    return reply({ error: "Unsupported print agent action." }, 400);
  } catch (error) {
    console.error("print-agent error:", error instanceof Error ? error.message.slice(0, 180) : "unknown");
    return reply({ error: error instanceof Error ? error.message : "Print agent service unavailable." }, 503);
  }
});
