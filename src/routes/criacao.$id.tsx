import { createFileRoute, notFound, Link } from "@tanstack/react-router";
import { getProject } from "@/lib/projects.functions";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Workspace } from "@/components/pr-ia/workspace";
export const Route = createFileRoute("/criacao/$id")({
  ssr: false,
  loader: async ({ params, context }) => {
    const project = await context.queryClient.ensureQueryData({
      queryKey: ["project", params.id],
      queryFn: () => getProject({ data: { id: params.id } }),
    });
    if (!project) throw notFound();
  },
  head: () => ({
    meta: [
      { title: "Sua criação — PR IA" },
      {
        name: "description",
        content: "Converse com a PR IA, acompanhe seu projeto e peça ajustes.",
      },
      { property: "og:title", content: "Sua criação — PR IA" },
      { property: "og:description", content: "Sua ideia ganha vida com a PR IA." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Creation,
  notFoundComponent: () => (
    <div className="p-10 text-center">
      Criação não encontrada. <Link to="/">Voltar</Link>
    </div>
  ),
  errorComponent: () => (
    <div className="p-10 text-center">
      Não consegui abrir esta criação. Entre na sua conta e tente novamente.{" "}
      <Link to="/">Voltar</Link>
    </div>
  ),
});
function Creation() {
  const { id } = Route.useParams();
  const { data } = useSuspenseQuery({
    queryKey: ["project", id],
    queryFn: () => getProject({ data: { id } }),
  });
  return data ? <Workspace key={id} project={data} /> : null;
}
