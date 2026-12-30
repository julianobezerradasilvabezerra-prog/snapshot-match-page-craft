import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ authenticated: vi.fn(), rpc: vi.fn(), from: vi.fn(), stream: vi.fn() }));
vi.mock("@/lib/projects.server", () => ({ authenticated: mocks.authenticated }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: mocks.rpc, from: mocks.from } }));
vi.mock("@/lib/gemini.server", () => ({ streamResponse: mocks.stream, GeminiError: class extends Error { filtered = false; } }));
import { generatePage } from "@/lib/generation.server";
const projectId = "11111111-1111-4111-8111-111111111111";
const requestId = "22222222-2222-4222-8222-222222222222";
const updates: unknown[] = [];
function request() {
  return new Request("http://localhost/api/generate-page", { method: "POST", body: JSON.stringify({ projectId, requestId, prompt: "Oi" }) });
}
beforeEach(() => {
  vi.clearAllMocks(); updates.length = 0;
  const project = { id: projectId, title: "Loja", code: "<html>Anterior</html>", messages: [] };
  const lookup = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: project, error: null }) };
  mocks.authenticated.mockResolvedValue({ userId: "owner", client: { from: vi.fn().mockReturnValue(lookup) } });
  mocks.rpc.mockResolvedValue({ data: "ok", error: null });
  mocks.from.mockImplementation(() => ({ update: (value: unknown) => {
    updates.push(value);
    const chain = { eq: vi.fn().mockReturnThis(), then: (resolve: (v: unknown) => void) => resolve({ error: null }) };
    return chain;
  } }));
});
describe("proteções existentes durante a troca da IA", () => {
  it("mantém o limite diário e não chama Gemini quando o limite acabou", async () => {
    mocks.rpc.mockResolvedValue({ data: "limit", error: null });
    const response = await generatePage(request());
    expect(response.status).toBe(409);
    expect((await response.json()).message).toContain("Seu limite diário acabou");
    expect(mocks.stream).not.toHaveBeenCalled();
    expect(updates).toHaveLength(0);
    expect(mocks.rpc).toHaveBeenCalledWith("reserve_generation", { p_run: requestId, p_user: "owner", p_project: projectId });
  });
  it("mostra erro simples, preserva o projeto e finaliza a execução como falha", async () => {
    mocks.stream.mockRejectedValue(new Error("provider-private-detail"));
    const response = await generatePage(request());
    const body = await response.text();
    expect(body).toContain("Não consegui concluir a resposta. Sua criação foi preservada.");
    expect(body).not.toContain("provider-private-detail");
    expect(body).not.toContain('"type":"done"');
    expect(updates).not.toContainEqual(expect.objectContaining({ code: expect.anything() }));
    expect(updates).toContainEqual({ status: "failed" });
  });
});
