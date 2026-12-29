import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  Suspense,
  type ReactNode,
} from "react";
import type { Session } from "@supabase/supabase-js";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { createProject, listProjects, getPlan, activateVip } from "@/lib/projects.functions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Plus, LogOut, ArrowUpRight, Crown } from "lucide-react";
interface Account {
  session: Session | null;
  ready: boolean;
  openLogin: () => void;
  start: (prompt: string) => Promise<void>;
  takePrompt: (id: string) => string;
}
const Context = createContext<Account | null>(null);
export function useAccount() {
  const context = useContext(Context);
  if (!context) throw new Error("Conta indisponível.");
  return context;
}
export function AccountProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const pending = useRef<{ id: string; prompt: string } | null>(null);
  const queued = useRef("");
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const create = useServerFn(createProject);
  const creating = useRef(false);
  useEffect(() => {
    let alive = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (alive) {
        setSession(data.session);
        setReady(true);
      }
    });
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setReady(true);
      void queryClient.invalidateQueries();
    });
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, [queryClient]);
  async function start(prompt: string) {
    if (!session) {
      queued.current = prompt;
      setOpen(true);
      return;
    }
    if (creating.current) return;
    creating.current = true;
    try {
      const project = await create({ data: { title: prompt.slice(0, 80) || "Nova conversa" } });
      pending.current = { id: project.id, prompt };
      await queryClient.invalidateQueries({ queryKey: ["projects"] });
      await navigate({ to: "/criacao/$id", params: { id: project.id } });
    } finally {
      creating.current = false;
    }
  }
  useEffect(() => {
    if (session && queued.current) {
      const prompt = queued.current;
      queued.current = "";
      setOpen(false);
      void start(prompt).catch(() => setOpen(true));
    }
  }, [session]);
  return (
    <Context.Provider
      value={{
        session,
        ready,
        openLogin: () => setOpen(true),
        start,
        takePrompt: (id) => {
          if (pending.current?.id !== id) return "";
          const prompt = pending.current.prompt;
          pending.current = null;
          return prompt;
        },
      }}
    >
      {children}
      <AuthDialog open={open} onOpenChange={setOpen} />
    </Context.Provider>
  );
}
function AuthDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [signup, setSignup] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      const result = signup
        ? await supabase.auth.signUp({
            email,
            password,
            options: { emailRedirectTo: window.location.origin },
          })
        : await supabase.auth.signInWithPassword({ email, password });
      if (result.error) {
        setNotice(
          signup
            ? "Não consegui criar a conta. Confira o e-mail e use uma senha forte."
            : "Não consegui entrar. Confira o e-mail, a senha e a confirmação do e-mail.",
        );
        return;
      }
      if (result.data.session) onOpenChange(false);
      else setNotice("Confira seu e-mail para confirmar a conta. Depois, entre aqui.");
    } catch {
      setNotice("Não consegui conectar. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <span className="brand-dot mb-3" />
          <DialogTitle className="text-2xl">
            {signup ? "Crie sua conta" : "Bem-vindo à PR IA"}
          </DialogTitle>
          <DialogDescription>Suas ideias, conversas e criações em um só lugar.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <label className="block text-sm">
            E-mail
            <Input
              className="mt-2"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
              maxLength={254}
            />
          </label>
          <label className="block text-sm">
            Senha
            <Input
              className="mt-2"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              autoComplete={signup ? "new-password" : "current-password"}
              maxLength={100}
            />
          </label>
          {notice && (
            <p role="status" className="text-sm text-muted-foreground">
              {notice}
            </p>
          )}
          <Button className="w-full" disabled={busy}>
            {busy ? "Aguarde…" : signup ? "Criar conta" : "Entrar"}
          </Button>
        </form>
        <Button
          variant="ghost"
          onClick={() => {
            setSignup(!signup);
            setNotice("");
          }}
        >
          {signup ? "Já tenho uma conta" : "Não tenho conta · Criar conta"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
export function Header() {
  const { session, ready, openLogin } = useAccount();
  return (
    <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-5 py-6">
      <Link to="/" className="flex items-center gap-2.5 text-xl font-bold">
        <span className="brand-dot" />
        PR IA
      </Link>
      <div className="flex items-center gap-2">
        {session ? (
          <>
            <Button asChild variant="ghost" size="sm">
              <Link to="/">Minhas criações</Link>
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Sair"
              onClick={() => void supabase.auth.signOut()}
            >
              <LogOut />
            </Button>
          </>
        ) : (
          <Button variant="outline" className="rounded-full" disabled={!ready} onClick={openLogin}>
            Entrar <ArrowUpRight className="size-4" />
          </Button>
        )}
      </div>
    </header>
  );
}
export function AccountOverview() {
  const { session } = useAccount();
  return session ? (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando suas criações…</p>}>
      <Overview />
    </Suspense>
  ) : null;
}
function Overview() {
  const list = useServerFn(listProjects),
    plan = useServerFn(getPlan),
    activate = useServerFn(activateVip);
  const queryClient = useQueryClient();
  const { data: projects } = useSuspenseQuery({ queryKey: ["projects"], queryFn: () => list() });
  const { data } = useSuspenseQuery({ queryKey: ["plan"], queryFn: () => plan() });
  const [key, setKey] = useState("");
  const [notice, setNotice] = useState("");
  const mutation = useMutation({
    mutationFn: () => activate({ data: { key } }),
    onSuccess: () => {
      setNotice("VIP ativado!");
      void queryClient.invalidateQueries({ queryKey: ["plan"] });
    },
    onError: (e) => setNotice(e.message),
  });
  return (
    <div className="space-y-4">
      <section className="rounded-2xl border bg-card/80 p-5">
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="flex items-center gap-2 font-medium">
            <Crown className="size-4" />
            {data.vip
              ? "VIP · Mensagens ilimitadas"
              : `FREE · ${Math.max(0, data.limit - data.used)} de ${data.limit} mensagens hoje`}
          </span>
          {data.isAdmin && (
            <Link to="/admin" className="underline">
              Admin
            </Link>
          )}
        </div>
        {!data.vip && (
          <>
            <p className="mt-2 text-xs text-muted-foreground">
              Cada mensagem conta. Renova à meia-noite, horário de Brasília.
            </p>
            <form
              className="mt-4 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                mutation.mutate();
              }}
            >
              <Input
                aria-label="Chave VIP"
                placeholder="Sua chave VIP · PRIA-…"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                maxLength={100}
              />
              <Button variant="secondary" disabled={mutation.isPending || key.length < 8}>
                Ativar
              </Button>
            </form>
          </>
        )}
        {notice && (
          <p role="status" className="mt-2 text-sm">
            {notice}
          </p>
        )}
      </section>
      <section className="rounded-2xl border bg-card/80 p-5">
        <div className="mb-3 flex justify-between">
          <h2 className="font-semibold">Minhas criações</h2>
          <Link to="/" aria-label="Nova criação">
            <Plus className="size-4" />
          </Link>
        </div>
        {projects.length ? (
          projects.map((project) => (
            <Link
              key={project.id}
              to="/criacao/$id"
              params={{ id: project.id }}
              className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-t py-3 text-sm"
            >
              <span className="truncate">{project.title}</span>
              <ArrowUpRight className="size-4 text-muted-foreground" />
            </Link>
          ))
        ) : (
          <p className="text-sm text-muted-foreground">Sua próxima ideia começa aqui.</p>
        )}
      </section>
    </div>
  );
}
