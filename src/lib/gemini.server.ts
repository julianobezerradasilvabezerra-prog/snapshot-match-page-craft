export class GatewayError extends Error {
  status: number; httpStatus: number;
  constructor(message: string, status = 500) {
    super(message);
    this.name = "GatewayError";
    this.status = status; this.httpStatus = status;
  }
}

function textOf(content: any): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content))
    return content.map((p) => p?.text ?? p?.content ?? "").join("");
  return content ? String(content) : "";
}

function toMessages(input: any[]): any[] {
  const msgs: any[] = [];
  for (const item of input ?? []) {
    if (!item) continue;
    if (item.type === "function_call") {
      msgs.push({
        role: "assistant",
        content: null,
        tool_calls: [{
          id: item.call_id ?? item.id ?? "call_1",
          type: "function",
          function: { name: item.name, arguments: item.arguments ?? "{}" },
        }],
      });
    } else if (item.type === "function_call_output") {
      msgs.push({
        role: "tool",
        tool_call_id: item.call_id,
        content: textOf(item.output),
      });
    } else if (item.role) {
      const role = item.role === "developer" ? "system" : item.role;
      msgs.push({ role, content: textOf(item.content) });
    }
  }
  return msgs;
}

export async function streamResponse(opts: any): Promise<any> {
  const apiKey = process.env["GEMINI_API_KEY"] || opts.apiKey;
  if (!apiKey) throw new GatewayError("GEMINI_API_KEY nao configurada", 401);

  const tools = (opts.tools ?? []).map((t: any) => ({
    type: "function",
    function: {
      name: t.name ?? t.function?.name,
      description: t.description ?? t.function?.description,
      parameters: t.parameters ?? t.function?.parameters,
    },
  }));

  const res = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    {
      method: "POST",
      signal: opts.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: process.env["GEMINI_MODEL"] || "gemini-2.5-flash",
        messages:[...(opts.instructions ? [{ role: "system", content: opts.instructions }] : []), ... toMessages(opts.input)],
        tools: tools.length ? tools : undefined,
        tool_choice: tools.length ? "auto" : undefined,
        stream: true,
        stream_options: { include_usage: true },
      }),
    },
  );

  if (!res.ok || !res.body) {
    const body = await res.text().catch(() => "");
    throw new GatewayError(`Gemini ${res.status}: ${body.slice(0, 300)}`, res.status);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  let usage: any = undefined;
  const calls = new Map<number, any>();

  const handle = (data: string) => {
    if (!data || data === "[DONE]") return;
    let chunk: any;
    try { chunk = JSON.parse(data); } catch { return; }
    if (chunk.usage) usage = chunk.usage;
    const delta = chunk.choices?.[0]?.delta;
    if (!delta) return;
    if (delta.content) {
      text += delta.content;
      opts.onEvent?.({ type: "response.output_text.delta", delta: delta.content });
    }
    for (const tc of delta.tool_calls ?? []) {
      const i = tc.index ?? 0;
      const cur = calls.get(i) ?? { id: tc.id ?? `call_${i}`, name: "", arguments: "" };
      if (tc.id) cur.id = tc.id;
      if (tc.function?.name) cur.name = tc.function.name;
      if (tc.function?.arguments) {
        cur.arguments += tc.function.arguments;
        opts.onEvent?.({
          type: "response.function_call_arguments.delta",
          delta: tc.function.arguments,
        });
      }
      calls.set(i, cur);
    }
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const t = line.trim();
      if (t.startsWith("data:")) handle(t.slice(5).trim());
    }
  }
  if (buffer.trim().startsWith("data:")) handle(buffer.trim().slice(5).trim());

  const outputItems: any[] = [];
  if (text)
    outputItems.push({
      type: "message", role: "assistant",
      content: [{ type: "output_text", text }],
    });
  for (const c of calls.values())
    outputItems.push({
      type: "function_call", call_id: c.id, id: c.id,
      name: c.name, arguments: c.arguments || "{}",
    });

  return { outputItems, output_text: text, usage };
}