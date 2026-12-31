import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CardApp } from "@/components/cartao/CardApp";
import { cardByToken } from "@/lib/cartao";
import { CARD_TEXTS } from "@/lib/i18n/cartao";
import { visitorLocale } from "@/lib/i18n/server";
import { UI } from "@/lib/i18n/ui";

type Props = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  return {
    title: CARD_TEXTS[await visitorLocale()].title,
    // o ícone no ecrã principal tem de abrir ESTE cartão, não o site
    manifest: `/cartao/${encodeURIComponent(token)}/manifest.webmanifest`,
    appleWebApp: { capable: true, title: "Cartão Brida", statusBarStyle: "black-translucent" },
  };
}

export default async function CartaoPessoal({ params }: Props) {
  const [{ token }, locale] = await Promise.all([params, visitorLocale()]);
  const card = await cardByToken(token, locale);
  if (!card) redirect("/cartao?link=invalido");
  const u = UI[locale].me;
  return (
    <CardApp
      token={token}
      locale={locale}
      vapidKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? ""}
      name={card.firstName}
      stamps={card.stamps}
      required={card.required}
      reward={card.reward}
      brand={card.brand}
      labels={{ client: u.client, stamps: u.stamps, equals: u.equals, flip: u.flip, rules: u.rules }}
    />
  );
}
