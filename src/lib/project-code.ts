import { z } from "zod";
export const editSchema = z.object({
  title: z.string().min(1).max(100),
  html: z.string().max(200000),
  edits: z.array(z.object({ find: z.string().min(1), replace: z.string() })).max(30),
});
export function applyProjectEdit(current: string, change: z.infer<typeof editSchema>) {
  if (!current) {
    if (!change.html.includes("<html") || change.edits.length)
      throw new Error("A criação não retornou uma página completa.");
    return change.html;
  }
  if (change.html || !change.edits.length)
    throw new Error("Para preservar seu projeto, envie somente os trechos alterados.");
  let result = current;
  for (const edit of change.edits) {
    if (result.split(edit.find).length !== 2)
      throw new Error(
        "Não foi possível localizar o trecho com segurança. Seu código anterior foi preservado.",
      );
    result = result.replace(edit.find, edit.replace);
  }
  return result;
}
export function partialHtml(args: string) {
  const match = /"html"\s*:\s*"/.exec(args);
  if (!match) return "";
  const rest = args.slice(match.index + match[0].length);
  let out = "";
  for (let i = 0; i < rest.length; i++) {
    const c = rest[i];
    if (c === '"') break;
    if (c !== "\\") {
      out += c;
      continue;
    }
    const next = rest[++i];
    if (!next) break;
    if (next === "u") {
      const hex = rest.slice(i + 1, i + 5);
      if (hex.length < 4) break;
      out += String.fromCharCode(parseInt(hex, 16));
      i += 4;
    } else out += { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" }[next] ?? next;
  }
  return out;
}
export function previewDocument(code: string) {
  return `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: https:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'">${code}`;
}
