import { agentRequest, getCardLink, json } from "@/lib/agente";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Link pessoal do cartão do próprio número. cartao:null = este número não tem ficha. */
export async function GET(req: Request) {
  const r = await agentRequest(req);
  if (r instanceof Response) return r;
  return json(await getCardLink(r.ctx));
}
