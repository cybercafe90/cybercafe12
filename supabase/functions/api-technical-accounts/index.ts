import { serviceClient, verifyOwner } from "../_shared/auth.ts";

const allowedOrigins = ["https://babacybercafe.in", "https://www.babacybercafe.in"];
function cors(request: Request): HeadersInit {
  const origin = request.headers.get("origin") ?? "";
  let allowed = allowedOrigins.includes(origin);
  try { const parsed = new URL(origin); allowed = allowed || (parsed.protocol === "https:" && (parsed.hostname === "babacybercafe.pages.dev" || parsed.hostname.endsWith(".babacybercafe.pages.dev"))); } catch { /* Ignore malformed origins. */ }
  return { "Access-Control-Allow-Origin": allowed ? origin : "https://babacybercafe.in", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Max-Age": "86400", "Vary": "Origin" };
}
function reply(request: Request, body: unknown, status = 200) { return new Response(JSON.stringify(body), { status, headers: { ...cors(request), "Content-Type": "application/json; charset=utf-8" } }); }

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors(request) });
  if (request.method !== "POST") return reply(request, { error: "Method not allowed." }, 405);
  const origin = request.headers.get("origin");
  if (origin && !allowedOrigins.includes(origin)) return reply(request, { error: "Origin not allowed." }, 403);
  try {
    const admin = serviceClient();
    const actor = await verifyOwner(request, admin);
    const body = await request.json();
    if (body.action === "list") {
      const { data, error } = await admin.from("api_technical_users").select("user_id,access_role,is_active,created_at").order("created_at", { ascending: false });
      if (error) throw error;
      const ids = (data ?? []).map((item) => item.user_id);
      const users = await Promise.all(ids.map(async (id) => {
        const { data: result } = await admin.auth.admin.getUserById(id);
        return [id, result.user?.email ?? null] as const;
      }));
      const emails = Object.fromEntries(users);
      return reply(request, { items: (data ?? []).map((item) => ({ ...item, email: emails[item.user_id] ?? null })) });
    }
    if (body.action === "invite") {
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      const accessRole = ["api_admin", "developer", "support_operator"].includes(body.access_role) ? body.access_role : "developer";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return reply(request, { error: "Enter a valid email address." }, 400);
      const { data, error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: "https://babacybercafe.in/api-control/login" });
      if (error || !data.user) return reply(request, { error: error?.message ?? "Invitation could not be created." }, 400);
      const { error: insertError } = await admin.from("api_technical_users").upsert({ user_id: data.user.id, access_role: accessRole, is_active: true, created_by: actor.id, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
      if (insertError) {
        await admin.auth.admin.deleteUser(data.user.id);
        throw insertError;
      }
      return reply(request, { message: "Invitation sent to " + email + ". The operator must open the email and set a password." });
    }
    if (body.action === "set_active") {
      if (typeof body.user_id !== "string" || typeof body.is_active !== "boolean") return reply(request, { error: "Invalid account update." }, 400);
      const { data, error } = await admin.from("api_technical_users").update({ is_active: body.is_active, updated_at: new Date().toISOString() }).eq("user_id", body.user_id).select("user_id,is_active").maybeSingle();
      if (error) throw error;
      if (!data) return reply(request, { error: "Technical account was not found." }, 404);
      return reply(request, { item: data });
    }
    return reply(request, { error: "Unsupported action." }, 400);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Request failed.";
    const status = /Unauthorized|sign-in|required|authorization/i.test(message) ? 403 : 400;
    return reply(request, { error: message }, status);
  }
});
