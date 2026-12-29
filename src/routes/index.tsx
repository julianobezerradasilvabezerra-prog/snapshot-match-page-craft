import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Header, AccountOverview, useAccount } from "@/components/pr-ia/account";
import { Composer } from "@/components/pr-ia/composer";
import { Button } from "@/components/ui/button";
import { ShoppingBag, ListTodo, Gamepad2, Calculator, MessageCircle } from "lucide-react";
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "PR IA — Nova experiência" },
      {
        name: "description",
        content: "Converse, transforme ideias em sites e ajuste suas criações com a PR IA.",
      },
      { property: "og:title", content: "PR IA — Nova experiência" },
      { property: "og:description", content: "Sua ideia. Uma conversa. Muitas possibilidades." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Home,
});
function Home() {
  const account = useAccount();
  const [running, setRunning] = useState(false);
  const [suggestion, setSuggestion] = useState("");
  const [error, setError] = useState("");
  const ideas = [
    {
      label: "Site para minha loja",
      prompt: "Crie um site para minha loja de roupas.",
      icon: ShoppingBag,
    },
    {
      label: "Lista de tarefas",
      prompt: "Crie um app de lista de tarefas funcional.",
      icon: ListTodo,
    },
    {
      label: "Jogo da cobrinha",
      prompt: "Crie um jogo da cobrinha com controles para celular.",
      icon: Gamepad2,
    },
    { label: "Calculadora", prompt: "Crie uma calculadora funcional.", icon: Calculator },
  ];
  async function send(text: string) {
    setRunning(true);
    setError("");
    try {
      await account.start(text);
    } catch {
      setError("Não consegui iniciar sua criação. Sua mensagem foi preservada.");
      throw new Error("Não consegui iniciar.");
    } finally {
      setRunning(false);
    }
  }
  return (
    <div className="aurora flex min-h-dvh flex-col">
      <Header />
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-7 px-5 pb-16 pt-12">
        <div className="text-center">
          <span className="mb-6 inline-flex items-center gap-2 rounded-full border bg-card/60 px-3 py-1.5 text-xs text-muted-foreground">
            <span className="brand-dot size-2!" />
            Nova experiência
          </span>
          <h1 className="text-balance text-4xl font-bold tracking-tight sm:text-5xl">
            O que vamos criar hoje?
          </h1>
          <p className="mt-4 text-base text-muted-foreground">
            Uma ideia, uma dúvida ou só um oi.
            <br className="sm:hidden" /> A conversa começa com você.
          </p>
        </div>
        <Composer running={running || !account.ready} onSend={send} suggestion={suggestion} />
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-center gap-2">
          {ideas.map((idea) => (
            <Button
              key={idea.label}
              variant="outline"
              className="rounded-full bg-background/40 text-xs"
              onClick={() => setSuggestion(idea.prompt)}
            >
              <idea.icon className="size-3.5" />
              {idea.label}
            </Button>
          ))}
        </div>
        <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <MessageCircle className="size-3.5" />
          Converse naturalmente. Crie no seu ritmo.
        </p>
        <AccountOverview />
      </main>
      <footer className="pb-5 text-center text-xs text-muted-foreground">
        PR IA · Suas ideias ganham vida.
      </footer>
    </div>
  );
}
