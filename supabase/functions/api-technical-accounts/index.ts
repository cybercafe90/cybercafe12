import { createClient, type SupabaseClient, type User } from "https://esm.sh/@supabase/supabase-js@2.57.0";

function serviceClient(): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Backend is not configured.");
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}
async function verifyOwner(request: Request, admin: SupabaseClient): Promise<User> {
  const authorization = request.headers.get("authorization");
  const token = authorization?.match(/^Bearer\\s+(.+)$/i)?.[1];
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!token || !anonKey) throw new Error("Unauthorized.");
  const userClient = createClient(Deno.env.get("SUPABASE_URL")!, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: { user }, error } = await userClient.auth.getUser(token);
  if (error || !user) throw new Error("Owner sign-in required.");
  const { data: role, error: roleError } = await admin.from("user_roles").select("role").eq("user_id", user.id).eq("role", "owner").maybeSingle();
  if (roleError || role?.role !== "owner") throw new Error("Owner authorization required.");
  return user;
}
const allowedOrigins = ["https://babacybercafe.in", "https://www.babacybercafe.in"];
function cors(request: Request): HeadersInit {
  const origin = request.headers.get("origin") ?? "";
  const allowed = allowedOrigins.includes(origin);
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
      const users = await Promise.all((data ?? []).map(async (item) => {
        const { data: result } = await admin.auth.admin.getUserById(item.user_id);
        return [item.user_id, result.user?.email ?? null] as const;
      }));
      const emails = Object.fromEntries(users);
      return reply(request, { items: (data ?? []).map((item) => ({ ...item, email: emails[item.user_id] ?? null })) });
    }
    if (body.action === "invite") {
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email) || email.length > 254) return reply(request, { error: "Enter a valid email address.", code: "INVALID_EMAIL" }, 400);
      const { data, error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: "https://babacybercafe.in/api-control/login" });
      if (error || !data.user) {
        console.error("[api-technical-accounts] invitation failed", { code: error?.code, status: error?.status, message: error?.message });
        return reply(request, { error: error?.message ?? "Invitation could not be created. Check the Supabase Auth email configuration.", code: error?.code ?? "INVITE_FAILED" }, error?.status && error.status >= 400 && error.status < 600 ? error.status : 400);
      }
      const { error: insertError } = await admin.from("api_technical_users").upsert({ user_id: data.user.id, access_role: "api_admin", is_active: true, created_by: actor.id, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
      if (insertError) {
        await admin.auth.admin.deleteUser(data.user.id);
        console.error("[api-technical-accounts] operator profile insert failed", { code: insertError.code, message: insertError.message });
        return reply(request, { error: "Invitation was created but operator access could not be saved. Contact the site administrator.", code: insertError.code ?? "PROFILE_INSERT_FAILED" }, 500);
      }
      return reply(request, { message: "API Operator invitation sent to " + email + ". The operator must open the email and set a password." });
    }
    if (body.action === "set_active") {
      if (typeof body.user_id !== "string" || typeof body.is_active !== "boolean") return reply(request, { error: "Invalid account update.", code: "INVALID_ACCOUNT_UPDATE" }, 400);
      const { data, error } = await admin.from("api_technical_users").update({ is_active: body.is_active, updated_at: new Date().toISOString() }).eq("user_id", body.user_id).select("user_id,is_active").maybeSingle();
      if (error) throw error;
      if (!data) return reply(request, { error: "Technical account was not found.", code: "ACCOUNT_NOT_FOUND" }, 404);
      return reply(request, { item: data });
    }
    return reply(request, { error: "Unsupported action.", code: "UNSUPPORTED_ACTION" }, 400);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Request failed.";
    console.error("[api-technical-accounts] request failed", { message });
    const status = /Unauthorized|sign-in|required|authorization/i.test(message) ? 403 : 400;
    return reply(request, { error: message, code: "REQUEST_FAILED" }, status);
  }
});
