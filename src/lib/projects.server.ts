import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
export async function authenticated(request: Request) {
  const token = request.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) throw new Error("Entre na sua conta para conversar.");
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
  const client = createClient<Database>(process.env["SUPABASE_URL"]!, key, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getClaims(token);
  if (error || !data?.claims.sub) throw new Error("Sua sessão expirou. Entre novamente.");
  return { client, userId: data.claims.sub };
}
export async function hashKey(key: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return Array.from(new Uint8Array(bytes), (x) => x.toString(16).padStart(2, "0")).join("");
}
export async function claimVip(userId: string, key: string) {
  const hash = await hashKey(key);
  const result = await supabaseAdmin
    .from("vip_keys")
    .update({ claimed_by: userId })
    .eq("key_hash", hash)
    .is("claimed_by", null)
    .select("id")
    .maybeSingle();
  if (result.error) throw new Error("Não consegui ativar sua chave.");
  if (!result.data) {
    const own = await supabaseAdmin
      .from("vip_keys")
      .select("id")
      .eq("key_hash", hash)
      .eq("claimed_by", userId)
      .maybeSingle();
    if (own.error || !own.data) throw new Error("Chave inválida ou já usada por outra conta.");
  }
  return { ok: true };
}
export async function makeVip(label: string) {
  const key = `PRIA-${crypto.randomUUID().toUpperCase()}`;
  const { error } = await supabaseAdmin
    .from("vip_keys")
    .insert({ key_hash: await hashKey(key), label });
  if (error) throw new Error("Não consegui emitir a chave.");
  return { key };
}
export async function planFor(userId: string) {
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const [vip, settings, runs, role] = await Promise.all([
    supabaseAdmin.from("vip_keys").select("id").eq("claimed_by", userId).limit(1),
    supabaseAdmin.from("app_settings").select("daily_limit").single(),
    supabaseAdmin
      .from("generation_runs")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .gte("created_at", `${day}T00:00:00-03:00`),
    supabaseAdmin
      .from("user_roles")
      .select("id")
      .eq("user_id", userId)
      .eq("role", "admin")
      .limit(1),
  ]);
  if (vip.error || settings.error || runs.error || role.error)
    throw new Error("Não consegui carregar seu plano.");
  return {
    vip: !!vip.data.length,
    limit: settings.data.daily_limit,
    used: runs.count ?? 0,
    isAdmin: !!role.data.length,
  };
}
