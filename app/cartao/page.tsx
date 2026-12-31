import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { LoyaltyCard } from "@/components/shared/LoyaltyCard";
import { cardPath, rewardIn } from "@/lib/cartao";
import { currentClientId } from "@/lib/client-session";
import { one } from "@/lib/db";
import { whatsappLink } from "@/lib/format";
import { CARD_TEXTS } from "@/lib/i18n/cartao";
import { visitorLocale } from "@/lib/i18n/server";
import { UI } from "@/lib/i18n/ui";

export const metadata: Metadata = { title: "Cartão" };

/**
 * Página do QR do salão. Aparelho já conhecido → o cartão dela. Senão, pede-o
 * pelo WhatsApp: a resposta só chega ao dono do número, por isso ninguém vê o
 * cartão de outra pessoa nem fica a saber quem é cliente.
 */
export default async function CartaoPage({ searchParams }: { searchParams: Promise<{ link?: string }> }) {
  const [{ link }, me, locale] = await Promise.all([searchParams, currentClientId(), visitorLocale()]);
  const path = me ? await cardPath(me) : null;
  if (path) redirect(path);

  const t = CARD_TEXTS[locale];
  const u = UI[locale].me;
  const s = await one<{ name: string; phone: string; whatsapp: string | null; required: number; reward: string; translated: string | null }>(
    `select name, phone, whatsapp, loyalty_stamps_required as required, loyalty_reward as reward, content_i18n -> $1 ->> 'loyaltyReward' as translated
       from public.salon_settings where id = 1`,
    [locale],
  );
  const brand = s?.name ?? "Brida Coiffeur";

  return (
    <div className="space-y-6 text-center">
      <header>
        <p className="font-label text-[11px] tracking-[0.35em] text-gold uppercase">{brand}</p>
        <h1 className="mt-2 font-serif text-4xl font-light">{t.title}</h1>
        <p className="mt-3 text-muted-foreground">{t.intro}</p>
      </header>
      {link === "invalido" && (
        <p role="alert" className="rounded-2xl border border-gold/40 p-4 text-sm">
          {t.invalid}
        </p>
      )}
      <LoyaltyCard
        name={u.client}
        stamps={0}
        required={s?.required ?? 10}
        reward={rewardIn(locale, s?.reward ?? "", s?.translated)}
        brand={brand}
        labels={{ client: u.client, stamps: u.stamps, equals: u.equals, flip: u.flip, rules: u.rules }}
      />
      <a
        href={whatsappLink(s?.whatsapp || s?.phone || "", t.askMessage)}
        className="flex min-h-14 items-center justify-center gap-2 rounded-full bg-gold px-6 font-medium text-black transition hover:brightness-110"
      >
        <MessageCircle className="size-5" aria-hidden /> {t.ask}
      </a>
      <p className="text-sm text-muted-foreground">{t.askNote}</p>
    </div>
  );
}
