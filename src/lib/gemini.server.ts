import { z } from "zod";

export class GeminiError extends Error {
  constructor(public readonly httpStatus = 500, public readonly filtered = false) {
    super("A IA não conseguiu responder. Tente novamente em instantes.");
    this.name = "GeminiError";
  }
}

type GenerationOptions = {
  model: "gemini-3.5-flash";
  instructions: string;
  input: { role: "developer" | "user" | "assistant"; content: string }[];
  max_output_tokens: number;
  tools: { type: "function"; name: string; description: string; strict: boolean; parameters: Record<string, unknown> }[];
};
type GenerationEvent =
  | { type: "response.output_text.delta"; delta: string }
  | { type: "response.output_item.added"; item: { type: "function_call"; call_id: string } }
  | { type: "response.function_call_arguments.delta"; delta: string }
  | { type: "response.completed" };

const chunkSchema = z.object({
  choices: z.array(z.object({
    delta: z.object({
      content: z.string().nullish(),
      refusal: z.string().nullish(),
      tool_calls: z.array(z.object({
        index: z.number().int().optional(),
        id: z.string().optional(),
        function: z.object({ name: z.string().optional(), arguments: z.string().optional() }).optional(),
      })).optional(),
    }),
    finish_reason: z.string().nullish(),
  })).optional(),
});

/** Adapt Gemini's real SSE deltas to the existing app protocol. No inference retries. */
export async function streamResponse(opts: GenerationOptions): Promise<AsyncGenerator<GenerationEvent>> {
  const apiKey = process.env["GEMINI_API_KEY"];
  if (!apiKey) throw new GeminiError(503);
  let response: Response;
  try {
    response = await fetch("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: opts.model,
        messages: [
          { role: "system", content: opts.instructions },
          ...opts.input.map((m) => ({ role: m.role === "developer" ? "system" : m.role, content: m.content })),
        ],
        max_tokens: opts.max_output_tokens,
        tools: opts.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.parameters } })),
        tool_choice: "auto",
        stream: true,
      }),
    });
  } catch { throw new GeminiError(); }
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new GeminiError(response.status);
  }
  const body = response.body;
  return (async function* (): AsyncGenerator<GenerationEvent> {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let terminal = false;
    let finished = false;
    const calls = new Set<number>();
    function* receive(frame: string): Generator<GenerationEvent> {
      const data = frame.split("\n").filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n").trim();
      if (!data) return;
      if (data === "[DONE]") { terminal = true; return; }
      if (terminal || finished) {
        // Usage-only frames are allowed after the finish reason, but no more output.
        const chunk = chunkSchema.parse(JSON.parse(data));
        if (chunk.choices?.length) throw new GeminiError();
        return;
      }
      const chunk = chunkSchema.parse(JSON.parse(data));
      const choice = chunk.choices?.[0];
      if (!choice) return;
      if (choice.delta.refusal || choice.finish_reason === "content_filter") throw new GeminiError(400, true);
      if (choice.delta.content) yield { type: "response.output_text.delta", delta: choice.delta.content };
      for (const [position, call] of (choice.delta.tool_calls ?? []).entries()) {
        // Gemini 3 may omit the index; a call is then identified by its position.
        const index = call.index ?? position;
        if (!calls.has(index)) {
          if (calls.size || call.function?.name !== "apply_project") throw new GeminiError();
          calls.add(index);
          yield { type: "response.output_item.added", item: { type: "function_call", call_id: call.id || `call_${index}` } };
        }
        if (call.function?.arguments) yield { type: "response.function_call_arguments.delta", delta: call.function.arguments };
      }
      if (choice.finish_reason) {
        // Gemini may finish a tool call with "stop"; truncation and filtering never confirm.
        if (choice.finish_reason !== "stop" && !(calls.size && choice.finish_reason === "tool_calls")) throw new GeminiError();
        finished = true;
      }
    }
    try {
      while (true) {
        const { done, value } = await reader.read();
        buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
        buffer = buffer.replace(/\r\n/g, "\n");
        let boundary: number;
        while ((boundary = buffer.indexOf("\n\n")) >= 0) {
          yield* receive(buffer.slice(0, boundary));
          buffer = buffer.slice(boundary + 2);
        }
        if (done) break;
      }
      if (buffer.trim()) yield* receive(buffer);
      if (!finished || !terminal) throw new GeminiError();
      yield { type: "response.completed" };
    } catch (error) {
      throw error instanceof GeminiError ? error : new GeminiError();
    } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
  })();
}
