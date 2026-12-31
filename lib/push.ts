import "server-only";
import webpush from "web-push";
import { exec, query } from "@/lib/db";

// Notificações push para os aparelhos do gerente (o telemóvel da dona com o painel
// instalado). Chegam mesmo com a app fechada. Aparelhos que deixaram de existir
// (a Apple/Google respondem 404/410) são apagados sozinhos.

let configured = false;
function setup(): boolean {
  if (configured) return true;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return false;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:admin@example.com", pub, priv);
  configured = true;
  return true;
}

type Subscription = { id: string; endpoint: string; p256dh: string; auth: string };

/** Envia para um aparelho. Os que deixaram de existir são apagados da tabela. */
async function sendTo(table: "push_subscriptions" | "card_push_subscriptions", s: Subscription, payload: PushPayload): Promise<boolean> {
  if (!setup()) return false;
  try {
    await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), {
      TTL: 60 * 60 * 24,
      urgency: "high",
      timeout: 10_000,
    });
    await exec(`update public.${table} set last_ok_at = now() where id = $1`, [s.id]);
    return true;
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) await exec(`delete from public.${table} where id = $1`, [s.id]).catch(() => {});
    else console.error("[push]", status, (e as Error).message);
    return false;
  }
}

/** Aviso no cartão de uma cliente (ver lib/cartao.ts). */
export const pushToCard = (s: Subscription, payload: PushPayload) => sendTo("card_push_subscriptions", s, payload);

export type PushPayload = { title: string; body: string; tag?: string; url?: string };

/** Envia para todos os aparelhos registados. Devolve quantos receberam. */
export async function pushToManagers(payload: PushPayload): Promise<number> {
  if (!setup()) return 0;
  const subs = await query<Subscription>(
    `select id, endpoint, p256dh, auth from public.push_subscriptions`,
  );
  const sent = await Promise.all(subs.map((s) => sendTo("push_subscriptions", s, payload)));
  return sent.filter(Boolean).length;
}
