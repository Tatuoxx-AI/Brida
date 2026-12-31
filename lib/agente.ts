import "server-only";
import { after } from "next/server";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { dbErrorMessage, one, query } from "@/lib/db";
import { bookingError, createBooking } from "@/lib/booking";
import { getWeekSlots } from "@/actions/agenda";
import { normalizePhone } from "@/lib/phone";
import { cardPath, notifyStamps, siteOrigin } from "@/lib/cartao";
import { rateLimit } from "@/lib/rate-limit";
import { notifyTelegram } from "@/lib/notify";
import { pushToManagers } from "@/lib/push";

/**
 * API para a central de agentes de WhatsApp (OpenWA + Claude).
 *
 * Autenticação, em todos os pedidos (a chave NUNCA viaja no pedido):
 *   X-Cliente-Telefone: <telefone do WhatsApp que está a falar>
 *   X-Agente-Ts:        <segundos desde 1970>
 *   X-Agente-Assinatura: hex(HMAC-SHA256(AGENT_API_KEY,
 *                          ts \n MÉTODO \n caminho?query \n telefone \n sha256hex(corpo)))
 *
 * Pedidos com mais de 60 s de diferença são recusados (um pedido capturado não
 * serve depois). Proteção extra recomendada: firewall do Vercel a aceitar
 * /api/agente/* só do IP da VPS da central.
 *
 * O telefone é a identidade da cliente: só se listam, alteram e cancelam as
 * marcações da ficha com esse telefone. Quem chama é a central, que o tira do
 * próprio WhatsApp — nunca do texto da conversa.
 */

const TZ = "Europe/Lisbon";
const HEADERS = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
const MAX_SKEW_SEC = 60;
const MAX_BODY = 16 * 1024;
/** marcações futuras ativas por cliente feitas/geridas pelo WhatsApp (evita esgotar a agenda) */
export const MAX_ACTIVE_PER_CLIENT = 3;

export type AgentCtx = { phone: string };
export type AgentRequest = { ctx: AgentCtx; body: unknown };

export function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: HEADERS });
}

const sha256hex = (s: string) => createHash("sha256").update(s).digest("hex");

/**
 * Caminho + query numa forma única (descodificada, parâmetros ordenados), para a
 * assinatura não depender de como cada lado codifica acentos, espaços ou aspas.
 * Tem de ser igual a canonicalTarget() em src/connectors/brida.ts da central.
 */
export function canonicalTarget(url: URL): string {
  let path = url.pathname;
  try {
    path = decodeURIComponent(path);
  } catch {
    /* fica como veio */
  }
  const q = [...url.searchParams.entries()]
    .sort(([a, x], [b, y]) => (a === b ? (x < y ? -1 : x > y ? 1 : 0) : a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
  return q ? `${path}?${q}` : path;
}

/** O que a central assina (tem de ser igual ao src/connectors/brida.ts da central). */
export function agentSignature(key: string, ts: string, method: string, target: string, phone: string, body: string) {
  return createHmac("sha256", key).update([ts, method.toUpperCase(), target, phone, sha256hex(body)].join("\n")).digest("hex");
}

/**
 * Valida assinatura, hora e telefone e lê o corpo. Devolve o pedido ou a resposta de erro.
 * `semTelefone`: pedido de sistema da central (ex.: lembretes), sem cliente — o
 * cabeçalho do telefone tem de vir VAZIO (é assinado assim) e ctx.phone fica "".
 */
export async function agentRequest(req: Request, opts: { semTelefone?: boolean } = {}): Promise<AgentRequest | Response> {
  const key = process.env.AGENT_API_KEY ?? "";
  // em produção a chave tem de ter pelo menos 32 caracteres; em dev aceita qualquer uma (ex.: "dev")
  const strongEnough = process.env.NODE_ENV === "production" ? key.length >= 32 : key.length > 0;
  if (!strongEnough) {
    return json({ ok: false, code: "AGENT_DISABLED", error: "Agente desligado (AGENT_API_KEY em falta ou curta)." }, 503);
  }
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "?";
  const unauthorized = () => json({ ok: false, code: "UNAUTHORIZED", error: "Pedido não autorizado." }, 401);
  // Cada mensagem de WhatsApp faz 2 pedidos, todos do mesmo IP (o do agente): folga para um dia cheio.
  // limite por IP (por instância — no Vercel, para um limite global use o firewall/WAF do projeto)
  if (!rateLimit(`agente-ip:${ip}`, 6000, 10 * 60_000)) return json({ ok: false, code: "RATE_LIMIT", error: "Demasiados pedidos." }, 429);

  const raw = await req.text();
  if (raw.length > MAX_BODY) return json({ ok: false, code: "INVALID", error: "Corpo grande demais." }, 413);

  const ts = req.headers.get("x-agente-ts") ?? "";
  const sig = (req.headers.get("x-agente-assinatura") ?? "").toLowerCase();
  const rawPhone = req.headers.get("x-cliente-telefone") ?? "";
  if (!/^\d{9,11}$/.test(ts) || Math.abs(Date.now() / 1000 - Number(ts)) > MAX_SKEW_SEC || !/^[0-9a-f]{64}$/.test(sig)) {
    return unauthorized();
  }
  const expected = agentSignature(key, ts, req.method, canonicalTarget(new URL(req.url)), rawPhone, raw);
  if (!timingSafeEqual(Buffer.from(sig, "hex"), Buffer.from(expected, "hex"))) return unauthorized();

  if (opts.semTelefone) {
    if (rawPhone !== "") return unauthorized();
    if (!rateLimit("agente:sistema", 3000, 10 * 60_000)) return json({ ok: false, code: "RATE_LIMIT", error: "Demasiados pedidos." }, 429);
    return { ctx: { phone: "" }, body: null };
  }
  const phone = normalizePhone(rawPhone);
  if (!phone) return json({ ok: false, code: "INVALID_PHONE", error: "Telefone da cliente em falta ou inválido." }, 400);
  if (!rateLimit(`agente:${phone}`, 150, 10 * 60_000)) {
    return json({ ok: false, code: "RATE_LIMIT", error: "Demasiados pedidos seguidos." }, 429);
  }
  let body: unknown = null;
  if (raw) {
    try {
      body = JSON.parse(raw);
    } catch {
      return json({ ok: false, code: "INVALID", error: "JSON inválido." }, 400);
    }
  }
  return { ctx: { phone }, body };
}

/** Texto escolhido pela cliente/modelo que vai para avisos da equipa: uma linha só, sem forjar linhas. */
const oneLine = (s: string) => s.replace(/[\r\n\u2028\u2029]+/g, " ").trim();

const ERROR_STATUS: Record<string, number> = {
  NOT_FOUND: 404,
  PERMISSION_DENIED: 404, // nunca revelar que a marcação existe e é de outra pessoa
  SLOT_UNAVAILABLE: 409,
  INVALID_STATUS: 409,
  CANCELLATION_WINDOW: 409,
  INVALID_SERVICES: 400,
  CLIENT_REQUIRED: 400,
  INVALID_PHONE: 400,
};

const NOT_FOUND = { ok: false, code: "NOT_FOUND", error: "Marcação não encontrada para este número." };

function fail(e: unknown) {
  const r = bookingError(dbErrorMessage(e));
  if (r.code === "PERMISSION_DENIED" || r.code === "NOT_FOUND") return json(NOT_FOUND, 404);
  return json({ ok: false, code: r.code, error: r.error }, ERROR_STATUS[r.code] ?? 500);
}

export function badRequest(err: z.ZodError) {
  return json({ ok: false, code: "INVALID", error: err.issues[0]?.message ?? "Dados inválidos." }, 400);
}

const fmtWhen = (iso: string) =>
  new Intl.DateTimeFormat("pt-PT", { dateStyle: "full", timeStyle: "short", timeZone: TZ }).format(new Date(iso));

async function clientIdByPhone(phone: string): Promise<string | null> {
  return (await one<{ id: string }>(`select id from public.profiles where phone = $1`, [phone]))?.id ?? null;
}

/**
 * Ficha do PRÓPRIO número (o do WhatsApp assinado): o nome, para a central não
 * voltar a perguntá-lo, e o cartão de carimbos (null sem ficha). Nunca devolve dados de outro número; sem ficha → null.
 */
export async function getClient(ctx: AgentCtx) {
  const row = await one<{ name: string | null; visits: number; stamps: number; required: number | null; reward: string | null }>(
    `select p.name, p.loyalty_points as stamps, s.loyalty_stamps_required as required, s.loyalty_reward as reward,
            (select count(*)::int from public.appointments a where a.client_id = p.id and a.status = 'completed') as visits
       from public.profiles p
       left join lateral (select loyalty_stamps_required, loyalty_reward from public.salon_settings where id = 1) s on true
      where p.phone = $1 and p.role = 'client'`,
    [ctx.phone],
  );
  const nome = row?.name?.trim();
  return {
    ok: true,
    cliente: nome ? { nome, visitas: row!.visits } : null,
    cartao: row ? { carimbos: row.stamps, meta: row.required, premio: row.reward } : null,
  };
}

/** Link pessoal do cartão no telemóvel. Só para o próprio número; sem ficha → null. */
export async function getCardLink(ctx: AgentCtx) {
  const id = await clientIdByPhone(ctx.phone);
  const path = id && (await cardPath(id));
  if (!path) return { ok: true, cartao: null };
  const link = `${await siteOrigin()}${path}`;
  return { ok: true, cartao: { link, imagem: `${link}/imagem` } };
}

// ---------------------------------------------------------------- informação

export async function getInfo() {
  const [settings, services, staff, hours] = await Promise.all([
    one<Record<string, unknown>>(
      `select name, tagline, about, phone, whatsapp, email, address, area, timezone, currency,
              min_lead_minutes, booking_horizon_days, cancellation_window_hours,
              assistant_name, assistant_instructions, loyalty_stamps_required, loyalty_reward
         from public.salon_settings where id = 1`,
    ),
    query(
      `select id, name, description, category, duration_minutes, price, is_addon
         from public.services where active order by is_addon, sort_order, name`,
    ),
    query(`select id, name, job_title, service_ids from public.public_staff order by team_order nulls last, name`),
    query(
      `select weekday, to_char(opens_at, 'HH24:MI') as opens_at, to_char(closes_at, 'HH24:MI') as closes_at, is_closed
         from public.business_hours order by weekday`,
    ),
  ]);
  // sem "agora": a central guarda isto em cache; a hora certa vai no contexto de cada mensagem
  return { ok: true, salao: settings, servicos: services, profissionais: staff, horario: hours };
}

/** AAAA-MM-DD que existe mesmo no calendário (2026-02-31 não passa). */
const realDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "data deve ser AAAA-MM-DD")
  .refine((d) => new Date(`${d}T12:00:00Z`).toISOString().slice(0, 10) === d, "data inexistente");

// ---------------------------------------------------------------- disponibilidade

export const AvailabilityQuery = z.object({
  data: realDate,
  servicos: z
    .string()
    .transform((s) => s.split(",").map((x) => x.trim()).filter(Boolean))
    .pipe(z.array(z.string().uuid("serviço inválido")).min(1, "indique pelo menos um serviço").max(5)),
  profissional: z.string().uuid().optional(),
  dias: z.coerce.number().int().min(1).max(7).default(3),
});

export async function getAvailability(q: z.infer<typeof AvailabilityQuery>) {
  const days = await getWeekSlots(q.data, q.dias, q.servicos, q.profissional ?? null);
  return {
    ok: true,
    dias: days.map((d) => ({
      data: d.date,
      fechado: d.closed,
      horarios: d.slots.map((s) => ({ inicio: s.start, hora: s.time, desconto: s.discount, profissionais: s.staffIds })),
    })),
  };
}

// ---------------------------------------------------------------- marcações

export async function listAppointments(ctx: AgentCtx) {
  const clientId = await clientIdByPhone(ctx.phone);
  if (!clientId) return { ok: true, marcacoes: [] };
  const rows = await query<{
    code: string;
    start_time: string;
    status: string;
    services: string;
    staff_name: string;
    total_price: number;
    service_ids: string[] | null;
  }>(
    `select * from public.agent_client_appointments($1)`,
    [clientId],
  );
  return {
    ok: true,
    marcacoes: rows.map((r) => ({
      codigo: r.code,
      inicio: r.start_time,
      quando: fmtWhen(r.start_time),
      estado: r.status,
      servicos: r.services,
      /** ids dos serviços (o menu do WhatsApp precisa deles para remarcar) */
      servicoIds: r.service_ids ?? [],
      profissional: r.staff_name,
      total: Number(r.total_price),
    })),
  };
}

/**
 * Marcações para os lembretes automáticos da central (24 h e 2 h antes, e o
 * agradecimento 4 h depois). Pedido de sistema, sem cliente: devolve só o
 * necessário para a mensagem — código, hora, estado, serviços, profissional,
 * primeiro nome e telefone. Janela: começou há até 36 h (a pergunta pós-serviço de
 * um atendimento longo ao fim do dia só sai na manhã seguinte) ou começa nas próximas 25 h.
 * Fica de fora: canceladas, faltas e as que ainda esperam o pagamento do sinal.
 */
export async function listReminders() {
  const rows = await query<{
    code: string;
    start_time: string;
    end_time: string;
    has_card: boolean;
    created_at: string;
    status: string;
    services: string;
    staff_name: string | null;
    name: string | null;
    phone: string | null;
  }>(
    `select a.code, a.start_time, a.end_time, (c.id is not null and nullif(c.phone, '') is not null) as has_card, a.created_at, a.status::text as status,
            coalesce((select string_agg(sv.name, ' + ' order by x.position)
                        from public.appointment_services x
                        join public.services sv on sv.id = x.service_id
                       where x.appointment_id = a.id), '') as services,
            st.name as staff_name,
            coalesce(c.name, a.guest_name) as name,
            coalesce(nullif(c.phone, ''), nullif(a.guest_phone, '')) as phone
       from public.appointments a
       left join public.profiles c on c.id = a.client_id
       left join public.profiles st on st.id = a.staff_id
      where a.start_time between now() - interval '36 hours' and now() + interval '25 hours'
        and a.status::text not in ('cancelled', 'no_show')
        and not (a.status = 'pending' and a.hold_expires_at is not null and not a.deposit_paid)
      order by a.start_time
      limit 300`,
  );
  return {
    ok: true,
    marcacoes: rows
      .map((r) => ({ ...r, phone: r.phone ? normalizePhone(r.phone) : null }))
      .filter((r) => r.phone)
      .map((r) => ({
        codigo: r.code,
        inicio: r.start_time,
        fim: r.end_time,
        ficha: r.has_card,
        criada: r.created_at,
        estado: r.status,
        servicos: r.services,
        profissional: r.staff_name?.trim().split(/\s+/)[0] ?? null,
        nome: r.name?.trim().split(/\s+/)[0] ?? null,
        telefone: r.phone,
      })),
  };
}

export const BusyQuery = z.object({
  de: realDate,
  dias: z.coerce.number().int().min(1).max(62).default(31),
});

/**
 * Tudo o que não se pode marcar, por profissional: marcações ativas, bloqueios da agenda e horas
 * fora do horário (mesmas regras de get_available_slots). Só horas e códigos, nunca dados de clientes.
 */
export async function listBusy(q: z.infer<typeof BusyQuery>) {
  const rows = await query<{ code: string | null; kind: string; staff_id: string; starts: string | Date; ends: string | Date }>(
    `with cfg as (select timezone as tz from public.salon_settings where id = 1),
     equipa as (select id from public.profiles where role in ('staff', 'admin') and active),
     dias as (select d::date as dia from generate_series($1::date, $1::date + ($2::int - 1), interval '1 day') as d),
     turnos as (
       select e.id as staff_id, d.dia, greatest(w.start_time, b.opens_at) as t0, least(w.end_time, b.closes_at) as t1
         from equipa e cross join dias d
         join public.business_hours b on b.weekday = extract(dow from d.dia) and not b.is_closed
         join public.staff_working_hours w on w.staff_id = e.id and w.weekday = b.weekday
       union all
       select e.id, d.dia, b.opens_at, b.closes_at
         from equipa e cross join dias d
         join public.business_hours b on b.weekday = extract(dow from d.dia) and not b.is_closed
        where not exists (select 1 from public.staff_working_hours w where w.staff_id = e.id)
     ),
     abertos as (select t.staff_id, t.dia, t.t0, t.t1 from turnos t where t.t0 < t.t1),
     limites as (
       select e.id as staff_id, d.dia, a.t0, a.t1,
              lag(a.t1) over w as antes, lead(a.t0) over w as depois
         from equipa e cross join dias d
         left join abertos a on a.staff_id = e.id and a.dia = d.dia
       window w as (partition by e.id, d.dia order by a.t0)
     ),
     fechados as (
       select staff_id, (dia + coalesce(antes, time '00:00')) as i, case when t0 is null then (dia + 1)::timestamp else dia + t0 end as f from limites
       union all
       select staff_id, dia + t1, (dia + 1)::timestamp from limites where t0 is not null and depois is null
     )
     select null as code, 'fechado' as kind, f.staff_id, f.i at time zone cfg.tz as starts, f.f at time zone cfg.tz as ends
       from fechados f, cfg where f.i < f.f
     union all
     select a.code, 'marcacao', a.staff_id, a.start_time, a.end_time
       from public.appointments a, cfg
      where a.staff_id is not null
        and a.status in ('pending', 'confirmed', 'in_progress')
        and (a.status <> 'pending' or a.hold_expires_at is null or a.hold_expires_at > now())
        and a.end_time > ($1::date)::timestamp at time zone cfg.tz
        and a.start_time < ($1::date + $2::int)::timestamp at time zone cfg.tz
     union all
     select null, 'bloqueio', e.id, b.start_time, b.end_time
       from public.blocked_slots b, equipa e, cfg
      where (b.staff_id is null or b.staff_id = e.id)
        and b.end_time > ($1::date)::timestamp at time zone cfg.tz
        and b.start_time < ($1::date + $2::int)::timestamp at time zone cfg.tz
     order by 4`,
    [q.de, q.dias],
  );
  const iso = (v: string | Date) => new Date(v).toISOString();
  return {
    ok: true,
    de: q.de,
    dias: q.dias,
    ocupado: rows.map((r) => ({ codigo: r.code, tipo: r.kind, profissional: r.staff_id, inicio: iso(r.starts), fim: iso(r.ends) })),
  };
}

export const CreateBody = z.object({
  servicos: z.array(z.string().uuid("serviço inválido")).min(1).max(5),
  inicio: z.string().datetime({ offset: true, message: "inicio deve ser data/hora ISO 8601" }),
  profissional: z.string().uuid().nullable().optional(),
  nome: z.string().max(80).transform(oneLine).pipe(z.string().min(2, "Falta o nome da cliente.")),
  notas: z.string().max(500).transform(oneLine).optional(),
});

export async function createAppointment(ctx: AgentCtx, body: z.infer<typeof CreateBody>) {
  // teto de marcações futuras por número: um número (ou um modelo enganado) não esgota a agenda
  const clientId = await clientIdByPhone(ctx.phone);
  if (clientId) {
    const active = await query(`select 1 from public.agent_client_appointments($1)`, [clientId]);
    if (active.length >= MAX_ACTIVE_PER_CLIENT) {
      return json(
        {
          ok: false,
          code: "TOO_MANY_ACTIVE",
          error: `Este número já tem ${active.length} marcações futuras. Para marcar mais, fale com a equipa do salão.`,
        },
        409,
      );
    }
  }
  const r = await createBooking({
    serviceIds: body.servicos,
    start: body.inicio,
    staffId: body.profissional ?? null,
    name: body.nome,
    phone: ctx.phone, // sempre o do WhatsApp, nunca um telefone escrito na conversa
    notes: body.notas ?? null,
    source: "whatsapp",
  });
  if (!r.ok) return json({ ok: false, code: r.code, error: r.error }, ERROR_STATUS[r.code] ?? 500);
  const b = r.booking;
  return json(
    {
      ok: true,
      marcacao: {
        codigo: b.code,
        inicio: b.startTime,
        quando: b.when,
        estado: b.status,
        servicos: b.services.join(" + "),
        profissional: b.staffName,
        total: b.total,
        desconto: b.discount,
      },
    },
    201,
  );
}

export const RescheduleBody = z.object({
  inicio: z.string().datetime({ offset: true, message: "inicio deve ser data/hora ISO 8601" }),
});

const CodeParam = z.string().trim().regex(/^#?[0-9A-Fa-f]{8}$/, "Código de marcação inválido.");

export function parseCode(raw: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return null; // "%E0%A4%A" e afins: 400, não 500
  }
  const r = CodeParam.safeParse(decoded);
  return r.success ? r.data : null;
}

/** Avisos à equipa depois de a operação já estar gravada: nunca podem transformar sucesso em erro. */
async function warnManagers(title: string, body: string, tag: string) {
  try {
    void pushToManagers({ title, body, tag }).catch(() => {});
    const s = await one<{ telegram_notify: boolean }>(`select telegram_notify from public.salon_settings where id = 1`);
    if (s?.telegram_notify) void notifyTelegram(`${title}\n${body}`).catch(() => {});
  } catch (e) {
    console.error("[agente] aviso à equipa falhou", e instanceof Error ? e.message : e);
  }
}

export async function rescheduleAppointment(ctx: AgentCtx, code: string, body: z.infer<typeof RescheduleBody>) {
  const clientId = await clientIdByPhone(ctx.phone);
  if (!clientId) return json(NOT_FOUND, 404);
  let ap: { code: string; start_time: string; status: string } | null;
  try {
    ap = await one(`select code, start_time, status from public.agent_reschedule_appointment($1, $2, $3::timestamptz)`, [
      code,
      clientId,
      body.inicio,
    ]);
  } catch (e) {
    return fail(e);
  }
  if (!ap) return fail("");
  await warnManagers("Marcação remarcada (WhatsApp)", `#${ap.code} → ${fmtWhen(ap.start_time)}`, `ap-${ap.code}`);
  return json({ ok: true, marcacao: { codigo: ap.code, inicio: ap.start_time, quando: fmtWhen(ap.start_time), estado: ap.status } });
}

export async function cancelAppointment(ctx: AgentCtx, code: string, reason: string | null) {
  const clientId = await clientIdByPhone(ctx.phone);
  if (!clientId) return json(NOT_FOUND, 404);
  let ap: { code: string; start_time: string } | null;
  try {
    ap = await one(`select code, start_time from public.agent_cancel_appointment($1, $2, $3)`, [code, clientId, reason?.slice(0, 300) ?? null]);
  } catch (e) {
    return fail(e);
  }
  if (!ap) return fail("");
  await warnManagers("Marcação cancelada (WhatsApp)", `#${ap.code} · ${fmtWhen(ap.start_time)}`, `ap-${ap.code}`);
  return json({ ok: true, marcacao: { codigo: ap.code, estado: "cancelled" } });
}

/** "CONFIRMAR #código" (o texto que o site prepara para o WhatsApp): confirma se a marcação for deste número. */
export async function confirmAppointment(ctx: AgentCtx, code: string) {
  const clientId = await clientIdByPhone(ctx.phone);
  if (!clientId) return json(NOT_FOUND, 404);
  let ap: { code: string; start_time: string; status: string } | null;
  try {
    ap = await one(`select code, start_time, status from public.agent_confirm_appointment($1, $2)`, [code, clientId]);
  } catch (e) {
    if (dbErrorMessage(e).includes("DEPOSIT_REQUIRED")) {
      return json({ ok: false, code: "DEPOSIT_REQUIRED", error: "Esta marcação tem um sinal por pagar; a confirmação fica feita com o pagamento." }, 409);
    }
    return fail(e);
  }
  if (!ap) return fail("");
  await warnManagers("Marcação confirmada (WhatsApp)", `#${ap.code} · ${fmtWhen(ap.start_time)}`, `ap-${ap.code}`);
  return json({ ok: true, marcacao: { codigo: ap.code, inicio: ap.start_time, quando: fmtWhen(ap.start_time), estado: ap.status } });
}

export const AttendanceBody = z.object({ veio: z.boolean() });

/** Até quando a resposta à pergunta pós-serviço ainda conclui a marcação. */
const ATTENDANCE_DAYS = 7;

/**
 * A cliente respondeu à pergunta pós-serviço. Veio → concluída (o trigger da base
 * dá 1 carimbo, uma só vez por marcação); não veio → falta. Só marcações DESTE
 * telefone, já terminadas e que a equipa ainda não fechou: o que a equipa decidiu manda.
 */
export async function registerAttendance(ctx: AgentCtx, code: string, body: z.infer<typeof AttendanceBody>) {
  const clientId = await clientIdByPhone(ctx.phone);
  if (!clientId) return json(NOT_FOUND, 404);
  const wanted = body.veio ? "completed" : "no_show";
  try {
    const done = await one<{ code: string }>(
      `update public.appointments set status = $3::public.appointment_status
        where code = $1 and client_id = $2 and status in ('confirmed', 'in_progress')
          and end_time <= now() and end_time > now() - make_interval(days => $4)
        returning code`,
      [code, clientId, wanted, ATTENDANCE_DAYS],
    );
    if (!done) {
      const now = await one<{ status: string }>(`select status::text as status from public.appointments where code = $1 and client_id = $2`, [code, clientId]);
      if (!now) return json(NOT_FOUND, 404);
      if (now.status !== wanted) return json({ ok: false, code: "INVALID_STATUS", error: "Esta marcação já não aceita esta resposta." }, 409);
    }
    if (done && body.veio) after(() => notifyStamps(clientId));
    // novo:false = já estava assim (resposta repetida ou fechada pela equipa): não houve outro carimbo.
    return json({ ok: true, estado: wanted, novo: !!done });
  } catch (e) {
    return fail(e);
  }
}

// ---------------------------------------------------------------- humano

export const HandoffBody = z.object({
  motivo: z.string().max(200).transform(oneLine).pipe(z.string().min(2)),
  resumo: z.string().trim().max(1000).optional(),
  nome: z.string().max(80).transform(oneLine).optional(),
});

/**
 * Avisa a equipa. Os textos vêm da conversa (logo, da cliente): vão marcados como
 * tal e numa linha só, para ninguém forjar "linhas" no aviso.
 * Devolve ok:false se nenhum canal conseguiu avisar — a central então não pausa o bot.
 */
export async function handoff(ctx: AgentCtx, body: z.infer<typeof HandoffBody>) {
  if (!rateLimit(`handoff:${ctx.phone}`, 3, 60 * 60_000)) {
    return json({ ok: true, jaAvisado: true }); // já avisámos há pouco: não encher o telemóvel da equipa
  }
  const who = body.nome ? `${body.nome} · ${ctx.phone}` : ctx.phone;
  const [push, tg] = await Promise.allSettled([
    // tocar na notificação liga logo para a cliente
    pushToManagers({
      title: "📞 Cliente pede atendimento — toque para ligar",
      body: `${who}\n(cliente) ${body.motivo}`,
      tag: `handoff-${ctx.phone}`,
      url: `tel:${ctx.phone}`,
    }),
    notifyTelegram(
      `🙋 Cliente pede atendimento humano no WhatsApp\n${who}\nMotivo (escrito na conversa): ${body.motivo}` +
        `\n\n📞 Ligar: ${ctx.phone}\n💬 WhatsApp: https://wa.me/${ctx.phone.replace(/\D/g, "")}` +
        (body.resumo ? `\n\n— resumo da conversa (não verificado) —\n${body.resumo}` : ""),
    ),
  ]);
  const delivered = (push.status === "fulfilled" && push.value > 0) || (tg.status === "fulfilled" && tg.value === true);
  if (!delivered) {
    return json({ ok: false, code: "NOTIFY_FAILED", error: "Não consegui avisar a equipa agora. Indique à cliente o telefone do salão." }, 502);
  }
  return json({ ok: true });
}
