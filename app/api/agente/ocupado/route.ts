import { BusyQuery, agentRequest, badRequest, json, listBusy } from "@/lib/agente";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Horas ocupadas ou fechadas de cada profissional, sem dados de clientes (pedido de sistema do WAHost). */
export async function GET(req: Request) {
  const r = await agentRequest(req, { semTelefone: true });
  if (r instanceof Response) return r;
  const q = BusyQuery.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return badRequest(q.error);
  return json(await listBusy(q.data));
}
