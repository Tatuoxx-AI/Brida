import { agentRequest, AttendanceBody, badRequest, json, parseCode, registerAttendance } from "@/lib/agente";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ code: string }> };

/** Resposta à pergunta pós-serviço: { veio: true } conclui e dá o carimbo; { veio: false } regista a falta. */
export async function POST(req: Request, { params }: Params) {
  const r = await agentRequest(req);
  if (r instanceof Response) return r;
  const code = parseCode((await params).code);
  if (!code) return json({ ok: false, code: "INVALID", error: "Código de marcação inválido." }, 400);
  const body = AttendanceBody.safeParse(r.body);
  if (!body.success) return badRequest(body.error);
  return registerAttendance(r.ctx, code, body.data);
}
