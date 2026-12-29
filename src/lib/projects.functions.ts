import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
export const listProjects = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("projects")
      .select("id,title,updated_at")
      .order("updated_at", { ascending: false })
      .order("id")
      .limit(100);
    if (error) throw new Error("Não consegui carregar suas criações.");
    return data;
  });
export const getProject = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ id: z.string() }))
  .handler(async ({ context, data }) => {
    if (!z.uuid().safeParse(data.id).success) return null;
    const result = await context.supabase
      .from("projects")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (result.error) throw new Error("Não consegui abrir esta criação.");
    return result.data;
  });
export const createProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ title: z.string().trim().min(1).max(100) }))
  .handler(async ({ context, data }) => {
    const result = await context.supabase
      .from("projects")
      .insert({ user_id: context.userId, title: data.title })
      .select("id")
      .single();
    if (result.error) throw new Error("Não consegui salvar sua criação.");
    return result.data;
  });
export const getPlan = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { planFor } = await import("./projects.server");
    return planFor(context.userId);
  });
export const activateVip = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ key: z.string().trim().min(8).max(100) }))
  .handler(async ({ context, data }) => {
    const { claimVip } = await import("./projects.server");
    return claimVip(context.userId, data.key);
  });
export const issueVip = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ label: z.string().trim().max(100) }))
  .handler(async ({ context, data }) => {
    const role = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (role.error || !role.data) throw new Error("Somente administradores podem emitir chaves.");
    const { makeVip } = await import("./projects.server");
    return makeVip(data.label);
  });
