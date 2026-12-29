import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useAccount, Header } from "./account";
import { Composer } from "./composer";
import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import { Tool, ToolHeader, ToolContent } from "@/components/ai-elements/tool";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { Button } from "@/components/ui/button";
import { Code, Eye, Download, Smartphone, Monitor } from "lucide-react";
import { previewDocument } from "@/lib/project-code";
const chatSchema = z.object({
  id: z.string(),
  role: z.enum(["user", "assistant"]),
  parts: z.array(z.object({ type: z.literal("text"), text: z.string() })),
});
type Chat = z.infer<typeof chatSchema>;
const eventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("delta"), text: z.string() }),
  z.object({ type: z.literal("status"), text: z.string() }),
  z.object({ type: z.literal("code"), code: z.string(), characters: z.number() }),
  z.object({ type: z.literal("done"), message: chatSchema, code: z.string(), title: z.string() }),
  z.object({ type: z.literal("error"), message: z.string(), discard: z.boolean().optional() }),
]);
export function Workspace({
  project,
}: {
  project: { id: string; title: string; code: string; messages: unknown };
}) {
  const account = useAccount();
  const queryClient = useQueryClient();
  const parsed = chatSchema.array().safeParse(project.messages);
  const [messages, setMessages] = useState<Chat[]>(parsed.success ? parsed.data : []);
  const [code, setCode] = useState(project.code);
  const [title, setTitle] = useState(project.title);
  const [running, setRunning] = useState(false);
  const [partial, setPartial] = useState("");
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [toolState, setToolState] = useState<
    "input-streaming" | "output-available" | "output-error" | null
  >(null);
  const [tab, setTab] = useState<"preview" | "code">("preview");
  const [mobile, setMobile] = useState(false);
  const lock = useRef(false);
  const history = useRef(messages);
  history.current = messages;
  const lastGood = useRef(project.code);
  const send = useCallback(
    async (prompt: string) => {
      if (lock.current) return;
      if (!account.session) {
        account.openLogin();
        return;
      }
      lock.current = true;
      setRunning(true);
      setError("");
      setPartial("");
      setToolState(null);
      setProgress("Entendendo seu pedido…");
      const id = crypto.randomUUID();
      setMessages([
        ...history.current,
        { id, role: "user", parts: [{ type: "text", text: prompt }] },
      ]);
      let completed = false;
      try {
        const result = await fetch("/api/generate-page", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${account.session.access_token}`,
          },
          body: JSON.stringify({ projectId: project.id, requestId: id, prompt }),
        });
        if (!result.ok || !result.body) {
          const body = z.object({ message: z.string() }).safeParse(await result.json());
          throw new Error(body.success ? body.data.message : "Não consegui conectar à IA.");
        }
        const reader = result.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = "";
        const receive = (line: string) => {
          if (!line.trim()) return;
          const event = eventSchema.parse(JSON.parse(line));
          if (event.type === "delta") setPartial((p) => p + event.text);
          else if (event.type === "status") setProgress(event.text);
          else if (event.type === "code") {
            setToolState("input-streaming");
            setCode(event.code);
            setProgress(
              `Escrevendo seu projeto · ${event.characters.toLocaleString("pt-BR")} caracteres`,
            );
          } else if (event.type === "done") {
            completed = true;
            setMessages((previous) => [...previous, event.message]);
            setPartial("");
            setCode(event.code);
            lastGood.current = event.code;
            setTitle(event.title);
            setToolState((previous) => (previous ? "output-available" : null));
          } else {
            completed = true;
            if (event.discard) setPartial("");
            setCode(lastGood.current);
            setToolState((previous) => (previous ? "output-error" : null));
            setError(event.message);
          }
        };
        while (true) {
          const chunk = await reader.read();
          if (chunk.done) break;
          buffer += chunk.value;
          let newline;
          while ((newline = buffer.indexOf("\n")) >= 0) {
            receive(buffer.slice(0, newline));
            buffer = buffer.slice(newline + 1);
          }
        }
        receive(buffer);
        if (!completed)
          throw new Error(
            "A conexão terminou antes da confirmação. Reabra a criação para conferir o resultado.",
          );
      } catch (e) {
        setCode(lastGood.current);
        setError(
          e instanceof Error ? e.message : "Não consegui concluir. Sua mensagem foi preservada.",
        );
        setToolState((previous) => (previous ? "output-error" : null));
      } finally {
        lock.current = false;
        setRunning(false);
        await queryClient.invalidateQueries({ queryKey: ["projects"] });
        await queryClient.invalidateQueries({ queryKey: ["plan"] });
      }
    },
    [account, project.id, queryClient],
  );
  useEffect(() => {
    const prompt = account.takePrompt(project.id);
    if (prompt) void send(prompt);
  }, [account, project.id, send]);
  function download() {
    const url = URL.createObjectURL(
      new Blob([lastGood.current], { type: "text/html;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "pr-ia-site.html";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  return (
    <div className="aurora flex min-h-dvh flex-col">
      <Header />
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 pb-4">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h1 className="truncate text-lg font-semibold">{title}</h1>
          <span className="shrink-0 rounded-full border bg-card px-3 py-1 text-xs text-muted-foreground">
            {running ? "Criando com você…" : "Sua conversa, sua criação"}
          </span>
        </div>
        <main className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(320px,0.8fr)_minmax(0,1.4fr)]">
          <section className="flex h-[620px] min-w-0 flex-col rounded-2xl border bg-card/85 lg:h-[calc(100dvh-170px)]">
            <Conversation>
              <ConversationContent>
                {messages.length === 0 && (
                  <div className="py-8">
                    <span className="brand-dot mb-4" />
                    <h2 className="font-semibold">Vamos dar vida à sua ideia?</h2>
                    <p className="mt-2 text-sm text-muted-foreground">
                      Pode falar do seu jeito. Estou aqui para conversar, explicar e criar com você.
                    </p>
                  </div>
                )}
                {messages.map((message) => (
                  <Message key={message.id} from={message.role}>
                    <span className="text-xs font-medium text-muted-foreground">
                      {message.role === "user" ? "Você" : "PR IA"}
                    </span>
                    <MessageContent
                      className={
                        message.role === "user" ? "bg-secondary text-secondary-foreground" : ""
                      }
                    >
                      {message.parts.map((part, index) => (
                        <MessageResponse key={index}>{part.text}</MessageResponse>
                      ))}
                    </MessageContent>
                  </Message>
                ))}
                {partial && (
                  <Message from="assistant">
                    <span className="text-xs text-muted-foreground">PR IA</span>
                    <MessageContent>
                      <MessageResponse>{partial}</MessageResponse>
                    </MessageContent>
                  </Message>
                )}
                {toolState && (
                  <Message from="assistant">
                    <Tool defaultOpen={false}>
                      <ToolHeader
                        type="tool-apply_project"
                        title="Criação do projeto"
                        state={toolState}
                      />
                      <ToolContent>
                        <p className="text-sm">{progress}</p>
                        <p className="mt-2 text-xs text-muted-foreground">
                          A versão anterior permanece salva até a conclusão.
                        </p>
                      </ToolContent>
                    </Tool>
                  </Message>
                )}
                {running && (
                  <div role="status" className="text-sm">
                    <Shimmer>{progress}</Shimmer>
                  </div>
                )}
                {error && (
                  <p
                    role="alert"
                    className="rounded-xl border border-destructive/40 p-3 text-sm text-destructive"
                  >
                    {error}
                  </p>
                )}
              </ConversationContent>
              <ConversationScrollButton />
            </Conversation>
            <div className="p-3">
              <Composer running={running} onSend={send} />
            </div>
          </section>
          <section className="flex h-[620px] min-w-0 flex-col overflow-hidden rounded-2xl border bg-card lg:h-[calc(100dvh-170px)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b p-2">
              <div className="flex gap-1">
                <Button
                  variant={tab === "preview" ? "secondary" : "ghost"}
                  size="sm"
                  onClick={() => setTab("preview")}
                >
                  <Eye />
                  Prévia
                </Button>
                <Button
                  variant={tab === "code" ? "secondary" : "ghost"}
                  size="sm"
                  onClick={() => setTab("code")}
                >
                  <Code />
                  Código
                </Button>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={mobile ? "Visualização desktop" : "Visualização celular"}
                  onClick={() => setMobile(!mobile)}
                >
                  {mobile ? <Monitor /> : <Smartphone />}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={download}
                  disabled={!lastGood.current || running}
                >
                  <Download />
                  Baixar HTML
                </Button>
              </div>
            </div>
            {code ? (
              tab === "code" ? (
                <pre className="flex-1 overflow-auto p-4 text-xs">
                  <code>{code}</code>
                </pre>
              ) : (
                <div className="flex min-h-0 flex-1 justify-center bg-muted/40 p-2">
                  <iframe
                    title="Prévia da criação"
                    srcDoc={previewDocument(code)}
                    sandbox="allow-scripts"
                    className={`${mobile ? "max-w-[390px]" : "w-full"} h-full flex-1 rounded-lg border bg-white`}
                  />
                </div>
              )
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
                <span className="brand-dot size-12!" />
                <h2 className="text-lg font-semibold">Sua ideia vai aparecer aqui.</h2>
                <p className="max-w-xs text-sm text-muted-foreground">
                  Peça um site ou um pequeno app. Acompanhe a prévia enquanto a PR IA escreve o
                  código.
                </p>
              </div>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}
