import { afterEach, describe, expect, it, vi } from "vitest";
import { GeminiError, streamResponse } from "@/lib/gemini.server";
const options = {
  model: "gemini-3.5-flash" as const,
  instructions: "Você é PR IA. Converse em português brasileiro.",
  input: [{ role: "user" as const, content: "Oi" }],
  max_output_tokens: 12000,
  tools: [{ type: "function" as const, name: "apply_project", description: "Criar", strict: true, parameters: { type: "object" } }],
};
function frame(delta: unknown, finish_reason: string | null = null) {
  return `data: ${JSON.stringify({ choices: [{ delta, finish_reason }] })}\n\n`;
}
function mockStream(parts: string[]) {
  vi.stubEnv("GEMINI_API_KEY", "test-only-not-a-credential");
  const encoder = new TextEncoder();
  const fetchMock = vi.fn().mockResolvedValue(new Response(new ReadableStream({
    start(controller) { for (const part of parts) controller.enqueue(encoder.encode(part)); controller.close(); },
  })));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
describe("streaming Gemini", () => {
  it("transmite texto e mantém modelo, personalidade, histórico e orçamento", async () => {
    const fetchMock = mockStream([frame({ content: "Olá!" }), frame({}, "stop"), "data: [DONE]"]);
    const events = [];
    for await (const e of await streamResponse(options)) events.push(e);
    expect(events).toEqual([{ type: "response.output_text.delta", delta: "Olá!" }, { type: "response.completed" }]);
    const request = JSON.parse(fetchMock.mock.calls[0]?.[1].body);
    expect(request.model).toBe("gemini-3.5-flash");
    expect(request.stream).toBe(true);
    expect(request.max_tokens).toBe(12000);
    expect(request.messages).toEqual([{ role: "system", content: options.instructions }, ...options.input]);
  });
  it("preserva deltas de ferramentas mesmo com frames divididos", async () => {
    const data = frame({ tool_calls: [{ index: 0, id: "call_0", function: { name: "apply_project", arguments: '{"html":"' } }] })
      + frame({ tool_calls: [{ index: 0, function: { arguments: '<html></html>"}' } }] }) + frame({}, "tool_calls") + "data: [DONE]";
    mockStream([data.slice(0, 17), data.slice(17)]);
    const events = [];
    for await (const e of await streamResponse(options)) events.push(e);
    expect(events).toEqual([
      { type: "response.output_item.added", item: { type: "function_call", call_id: "call_0" } },
      { type: "response.function_call_arguments.delta", delta: '{"html":"' },
      { type: "response.function_call_arguments.delta", delta: '<html></html>"}' },
      { type: "response.completed" },
    ]);
  });
  it("aceita a chamada do Gemini 3 sem índice e encerrada com stop", async () => {
    mockStream([frame({ tool_calls: [{ id: "call_9", function: { name: "apply_project", arguments: '{"title":"Loja"}' } }] }), frame({}, "stop"), "data: [DONE]"]);
    const events = [];
    for await (const e of await streamResponse(options)) events.push(e);
    expect(events).toEqual([
      { type: "response.output_item.added", item: { type: "function_call", call_id: "call_9" } },
      { type: "response.function_call_arguments.delta", delta: '{"title":"Loja"}' },
      { type: "response.completed" },
    ]);
  });
  it.each(["length", "content_filter"])("não confirma geração encerrada por %s", async (reason) => {
    mockStream([frame({}, reason), "data: [DONE]"]);
    await expect((async () => { for await (const _e of await streamResponse(options)) { /* drain */ } })()).rejects.toBeInstanceOf(GeminiError);
  });
  it("não confirma uma conexão incompleta", async () => {
    mockStream([frame({ content: "Parcial" })]);
    await expect((async () => { for await (const _e of await streamResponse(options)) { /* drain */ } })()).rejects.toBeInstanceOf(GeminiError);
  });
  it("não expõe detalhes de erro nem repete a chamada", async () => {
    const fetchMock = mockStream([]);
    fetchMock.mockResolvedValue(new Response("provider-private-error", { status: 429 }));
    await expect(streamResponse(options)).rejects.toThrow("A IA não conseguiu responder. Tente novamente em instantes.");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("não chama o provedor quando falta a chave", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock);
    await expect(streamResponse(options)).rejects.toBeInstanceOf(GeminiError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
