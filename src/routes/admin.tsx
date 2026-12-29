import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { issueVip } from "@/lib/projects.functions";
import { Header } from "@/components/pr-ia/account";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Administração — PR IA" },
      { name: "description", content: "Emissão protegida de chaves VIP da PR IA." },
      { property: "og:title", content: "Administração — PR IA" },
      { property: "og:description", content: "Emissão protegida de chaves VIP." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Admin,
});
function Admin() {
  const issue = useServerFn(issueVip);
  const [label, setLabel] = useState("");
  const mutation = useMutation({ mutationFn: () => issue({ data: { label } }) });
  return (
    <div className="aurora min-h-dvh">
      <Header />
      <main className="mx-auto max-w-lg space-y-5 px-5 py-12">
        <h1 className="text-3xl font-bold">Chaves VIP</h1>
        <p className="text-sm text-muted-foreground">
          Somente contas autorizadas podem emitir uma chave. Ela fica vinculada à primeira conta que
          a ativar.
        </p>
        <form
          className="space-y-4 rounded-2xl border bg-card p-5"
          onSubmit={(e) => {
            e.preventDefault();
            mutation.mutate();
          }}
        >
          <Input
            aria-label="Identificação da chave"
            placeholder="Identificação da chave"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            maxLength={100}
          />
          <Button disabled={mutation.isPending}>Emitir chave</Button>
          {mutation.error && (
            <p role="alert" className="text-sm text-destructive">
              {mutation.error.message}
            </p>
          )}
          {mutation.data && (
            <div>
              <p className="mb-2 text-sm">Guarde esta chave; ela não será exibida novamente.</p>
              <code className="break-all text-sm">{mutation.data.key}</code>
            </div>
          )}
        </form>
      </main>
    </div>
  );
}
