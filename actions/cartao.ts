"use server";

import { z } from "zod";
import { exec, one } from "@/lib/db";
import { cardClient } from "@/lib/cartao";
import { isPushEndpoint } from "@/lib/cartao-token";
import { LOCALES } from "@/lib/i18n/locales";
import { rateLimit } from "@/lib/rate-limit";

// Avisos do cartão no telemóvel da cliente. Quem prova que o cartão é dela é o
// próprio link pessoal, enviado para o WhatsApp dela.

const Sub = z.object({
  endpoint: z.string().max(1000).refine(isPushEndpoint),
  keys: z.object({ p256dh: z.string().regex(/^[A-Za-z0-9_=-]{40,200}$/), auth: z.string().regex(/^[A-Za-z0-9_=-]{10,60}$/) }),
});
const MAX_DEVICES = 5;

export async function saveCardPush(token: string, raw: unknown, locale: string): Promise<boolean> {
  const id = await cardClient(String(token ?? ""));
  const sub = Sub.safeParse(raw);
  if (!id || !sub.success || !rateLimit(`cartao-push:${id}`, 20, 60_000)) return false;
  const l = z.enum(LOCALES).catch("pt").parse(locale);
  const { endpoint, keys } = sub.data;
  // quem liga agora (ou volta a ligar) começa a contar do saldo de hoje: o que já tinha não é novidade
  await exec(
    `update public.loyalty_cards c set notified_stamps = p.loyalty_points from public.profiles p
      where p.id = c.client_id and c.client_id = $1
        and (c.notified_stamps is null or not exists (select 1 from public.card_push_subscriptions s where s.client_id = $1))`,
    [id],
  );
  await exec(
    `insert into public.card_push_subscriptions (client_id, endpoint, p256dh, auth, locale) values ($1, $2, $3, $4, $5)
     on conflict (endpoint) do update set client_id = excluded.client_id, p256dh = excluded.p256dh, auth = excluded.auth, locale = excluded.locale`,
    [id, endpoint, keys.p256dh, keys.auth, l],
  );
  // guarda só os aparelhos mais recentes
  await exec(
    `delete from public.card_push_subscriptions where client_id = $1 and id not in
       (select id from public.card_push_subscriptions where client_id = $1 order by created_at desc limit ${MAX_DEVICES})`,
    [id],
  );
  return true;
}

/** Este aparelho recebe os avisos DESTE cartão? (pode ter ligado os de outro) */
export async function hasCardPush(token: string, endpoint: string): Promise<boolean> {
  const id = await cardClient(String(token ?? ""));
  if (!id) return false;
  return !!(await one(`select 1 from public.card_push_subscriptions where client_id = $1 and endpoint = $2`, [id, String(endpoint ?? "")]));
}

export async function removeCardPush(token: string, endpoint: string): Promise<boolean> {
  const id = await cardClient(String(token ?? ""));
  if (!id) return false;
  await exec(`delete from public.card_push_subscriptions where client_id = $1 and endpoint = $2`, [id, String(endpoint ?? "")]);
  const left = await one(`select 1 from public.card_push_subscriptions where client_id = $1 limit 1`, [id]);
  if (!left) await exec(`update public.loyalty_cards set notified_stamps = null where client_id = $1`, [id]);
  return true;
}
