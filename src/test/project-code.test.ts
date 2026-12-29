import { describe, expect, it } from "vitest";
import { applyProjectEdit, partialHtml, previewDocument } from "@/lib/project-code";
describe("preservação de projetos", () => {
  it("altera somente o trecho solicitado", () => {
    const original = '<html><h1>Loja</h1><button onclick="comprar()">Comprar</button></html>';
    expect(
      applyProjectEdit(original, {
        title: "Loja",
        html: "",
        edits: [{ find: "<h1>Loja</h1>", replace: "<h1>Minha loja</h1>" }],
      }),
    ).toBe('<html><h1>Minha loja</h1><button onclick="comprar()">Comprar</button></html>');
  });
  it("não recria o projeto durante um ajuste", () => {
    expect(() =>
      applyProjectEdit("<html>Anterior</html>", {
        title: "Novo",
        html: "<html>Novo</html>",
        edits: [],
      }),
    ).toThrow();
  });
  it("recusa alterações em trechos ambíguos", () => {
    expect(() =>
      applyProjectEdit("a a", { title: "Novo", html: "", edits: [{ find: "a", replace: "b" }] }),
    ).toThrow();
  });
  it("renderiza código parcial real com escapes", () => {
    expect(partialHtml('{"title":"Loja","html":"<html>\\n<h1>Oi')).toBe("<html>\n<h1>Oi");
  });
  it("bloqueia envio de dados pela prévia", () => {
    expect(previewDocument("<html>Teste</html>")).toContain(
      "connect-src 'none'; form-action 'none'",
    );
  });
});
