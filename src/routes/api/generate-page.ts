import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/generate-page")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { generatePage } = await import("@/lib/generation.server");
        return generatePage(request);
      },
    },
  },
});
