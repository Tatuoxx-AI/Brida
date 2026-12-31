import "server-only";
import { headers } from "next/headers";
import { exec, one, query } from "@/lib/db";
import { cardToken, readCardToken } from "@/lib/cartao-token";
import { CARD_TEXTS, stampNotice } from "@/lib/i18n/cartao";
import { isLocale, type Locale } from "@/lib/i18n/locales";
import { pushToCard } from "@/lib/push";

// Cartão de carimbos no telemóvel: link pessoal, dados do cartão e avisos.

function secret() {
  const s = process.env.MANAGER_SESSION_SECRET || process.env.DATA_ENCRYPTION_KEY;
  if (!s) throw new Error("MANAGER_SESSION_SECRET não definido");
  return s;
}

/** Endereço por onde o site está a ser visitado: os links servem no domínio que estiver a funcionar. */
export async function siteOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3240";
  const proto = h.get("x-forwarded-proto")?.split(",")[0] ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/** Caminho do cartão desta ficha (cria o cartão na primeira vez). null = não é uma cliente. */
export async function cardPath(clientId: string): Promise<string | null> {
  const c = await one<{ link_version: number }>(
    `insert into public.loyalty_cards (client_id) select id from public.profiles where id = $1 and role = 'client'
     on conflict (client_id) do update set client_id = excluded.client_id returning link_version`,
    [clientId],
  );
  return c ? `/cartao/${cardToken(clientId, c.link_version, secret())}` : null;
}

/** Anula o link antigo (telemóvel perdido, link reenviado) e os avisos ligados a ele. */
export async function renewCard(clientId: string): Promise<string | null> {
  await exec(`update public.loyalty_cards set link_version = link_version + 1, notified_stamps = null where client_id = $1`, [clientId]);
  await exec(`delete from public.card_push_subscriptions where client_id = $1`, [clientId]);
  return cardPath(clientId);
}

export type Card = { clientId: string; firstName: string; stamps: number; required: number; reward: string; brand: string };

// a recompensa de origem não passa pela tradução automática
const DEFAULT_REWARD: Record<Locale, string> = {
  pt: "Uma hidratação grátis",
  en: "A free deep-conditioning treatment",
  fr: "Un soin hydratant offert",
  es: "Una hidratación gratis",
  de: "Eine gratis Feuchtigkeitspflege",
};
export const rewardIn = (locale: Locale, reward: string, translated: string | null | undefined) =>
  locale === "pt" ? reward : reward === DEFAULT_REWARD.pt ? DEFAULT_REWARD[locale] : (translated ?? reward);

/** Id da ficha de um link válido e não anulado. */
export async function cardClient(token: string): Promise<string | null> {
  const t = readCardToken(token, secret());
  if (!t) return null;
  const c = await one(`select 1 from public.loyalty_cards where client_id = $1 and link_version = $2`, [t.clientId, t.version]);
  return c ? t.clientId : null;
}

export async function cardByToken(token: string, locale: Locale): Promise<Card | null> {
  const id = await cardClient(token);
  if (!id) return null;
  const r = await one<{ name: string; stamps: number; required: number; reward: string; brand: string; translated: string | null }>(
    `select p.name, p.loyalty_points as stamps, s.loyalty_stamps_required as required, s.loyalty_reward as reward, s.name as brand,
            s.content_i18n -> $2 ->> 'loyaltyReward' as translated
       from public.profiles p join public.salon_settings s on s.id = 1 where p.id = $1`,
    [id, locale],
  );
  if (!r) return null;
  return { clientId: id, firstName: firstName(r.name), stamps: r.stamps, required: r.required, reward: rewardIn(locale, r.reward, r.translated), brand: r.brand };
}

const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? n;

type Target = { id: string; endpoint: string; p256dh: string; auth: string; locale: string; client_id: string; name: string; version: number };
const targets = (clientIds: string[]) =>
  query<Target>(
    `select s.id, s.endpoint, s.p256dh, s.auth, s.locale, s.client_id, p.name, c.link_version as version
       from public.card_push_subscriptions s join public.profiles p on p.id = s.client_id join public.loyalty_cards c on c.client_id = s.client_id
      where s.client_id = any($1::uuid[])`,
    [clientIds],
  );
/** Clientes a quem nenhum aparelho recebeu o aviso. */
const unreached = (list: Target[], sent: boolean[]) => {
  const ok = new Set(list.filter((_, i) => sent[i]).map((t) => t.client_id));
  return new Set(list.map((t) => t.client_id).filter((id) => !ok.has(id)));
};
const localeOf = (t: Target): Locale => (isLocale(t.locale) ? t.locale : "pt");

/**
 * Avisa as clientes cujo saldo mudou (uma, ou todas com null). Nunca lança: um
 * aviso que falha não pode estragar o carimbo que lhe deu origem.
 */
export async function notifyStamps(clientId: string | null): Promise<number> {
  try {
    const due = await query<{ client_id: string; before: number; after: number }>(`select * from public.card_claim_stamp_notices($1)`, [clientId]);
    if (!due.length) return 0;
    const s = await one<{ name: string; required: number; reward: string; i18n: Record<string, { loyaltyReward?: string }> | null }>(
      `select name, loyalty_stamps_required as required, loyalty_reward as reward, content_i18n as i18n from public.salon_settings where id = 1`,
    );
    if (!s) return 0;
    const by = new Map(due.map((d) => [d.client_id, d]));
    const list = await targets([...by.keys()]);
    const sent = await Promise.all(
      list.map((t) => {
        const d = by.get(t.client_id)!;
        const l = localeOf(t);
        const body = stampNotice(l, d.before, d.after, s.required, rewardIn(l, s.reward, s.i18n?.[l]?.loyaltyReward));
        return pushToCard(t, { title: s.name, body, tag: "carimbos", url: `/cartao/${cardToken(t.client_id, t.version, secret())}` });
      }),
    );
    // não chegou a nenhum aparelho: fica por avisar, para a tarefa diária tentar outra vez
    for (const id of unreached(list, sent)) {
      const d = by.get(id)!;
      await exec(`update public.loyalty_cards set notified_stamps = $2 where client_id = $1 and notified_stamps = $3`, [id, d.before, d.after]);
    }
    return sent.filter(Boolean).length;
  } catch (e) {
    console.error("[cartao] aviso de carimbo", (e as Error).message);
    return 0;
  }
}

/** Uma vez por dia: pergunta pela próxima marcação a quem já passou do seu ritmo. */
export async function notifyRebook(): Promise<number> {
  try {
    const due = await query<{ client_id: string }>(`select client_id from public.card_claim_rebook_notices()`);
    if (!due.length) return 0;
    const list = await targets(due.map((d) => d.client_id));
    const sent = await Promise.all(
      list.map((t) => {
        const p = CARD_TEXTS[localeOf(t)].push;
        return pushToCard(t, { title: p.rebookTitle, body: p.rebook(firstName(t.name)), tag: "proxima", url: "/#agenda" });
      }),
    );
    for (const id of unreached(list, sent)) await exec(`update public.loyalty_cards set rebook_sent_at = null where client_id = $1`, [id]);
    return sent.filter(Boolean).length;
  } catch (e) {
    console.error("[cartao] próxima marcação", (e as Error).message);
    return 0;
  }
}
