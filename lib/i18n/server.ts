import "server-only";
import { cookies, headers } from "next/headers";
import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale, type Locale } from "./locales";

/** Língua escolhida neste aparelho (cookie "lang"); português se ainda não escolheu. */
export async function getLocale(): Promise<Locale> {
  const v = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(v) ? v : DEFAULT_LOCALE;
}

/** Como getLocale, mas quem ainda não escolheu vê a língua do telemóvel (páginas sem a janela de escolha). */
export async function visitorLocale(): Promise<Locale> {
  const v = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(v)) return v;
  const wanted = ((await headers()).get("accept-language") ?? "").split(",").map((l) => l.trim().slice(0, 2).toLowerCase());
  return wanted.find(isLocale) ?? DEFAULT_LOCALE;
}

/** true se o visitante ainda não escolheu a língua (mostra a janela de escolha). */
export async function hasChosenLocale(): Promise<boolean> {
  return isLocale((await cookies()).get(LOCALE_COOKIE)?.value);
}
