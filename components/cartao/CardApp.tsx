"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BellRing, CalendarCheck, Check, Share, Smartphone } from "lucide-react";
import { hasCardPush, removeCardPush, saveCardPush } from "@/actions/cartao";
import { LoyaltyCard, type LoyaltyLabels } from "@/components/shared/LoyaltyCard";
import { CARD_TEXTS } from "@/lib/i18n/cartao";
import type { Locale } from "@/lib/i18n/locales";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
type Alerts = "hidden" | "off" | "on" | "denied" | "busy";

const keyBytes = (b64: string) => {
  const raw = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const isInstalled = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

const panel = "rounded-3xl border border-gold/20 bg-[#141210] p-5";
const button = "flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-6 text-sm font-medium transition disabled:opacity-60";

export function CardApp(props: {
  token: string;
  locale: Locale;
  vapidKey: string;
  name: string;
  stamps: number;
  required: number;
  reward: string;
  brand: string;
  labels: LoyaltyLabels;
}) {
  const { token, locale, vapidKey, name, stamps, required, reward, brand, labels } = props;
  const t = CARD_TEXTS[locale];
  const router = useRouter();
  const [device, setDevice] = useState<"ios" | "other" | null>(null); // null: já instalado, ou ainda não se sabe
  const [install, setInstall] = useState<InstallEvent | null>(null);
  const [alerts, setAlerts] = useState<Alerts>("hidden");
  const [error, setError] = useState(false);

  // o número de carimbos é sempre o do momento em que se olha para o cartão
  useEffect(() => {
    const refresh = () => document.visibilityState === "visible" && router.refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [router]);

  useEffect(() => {
    if (!isInstalled()) setDevice(isIos() ? "ios" : "other");
    const before = (e: Event) => {
      e.preventDefault();
      setInstall(e as InstallEvent);
    };
    const done = () => setDevice(null);
    window.addEventListener("beforeinstallprompt", before);
    window.addEventListener("appinstalled", done);
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/cartao/sw.js", { scope: "/cartao/" })
        .then(async (reg) => {
          // no iPhone os avisos só existem depois de o cartão estar no ecrã principal
          if (!vapidKey || !("PushManager" in window) || !("Notification" in window)) return;
          if (Notification.permission === "denied") return setAlerts("denied");
          const sub = await reg.pushManager.getSubscription();
          setAlerts(sub && (await hasCardPush(token, sub.endpoint)) ? "on" : "off");
        })
        .catch(() => {});
    }
    return () => {
      window.removeEventListener("beforeinstallprompt", before);
      window.removeEventListener("appinstalled", done);
    };
  }, [token, vapidKey]);

  const turnOn = useCallback(async () => {
    setError(false);
    try {
      // o pedido de autorização tem de ser a primeira coisa depois do toque (regra do iPhone)
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return setAlerts(permission === "denied" ? "denied" : "off");
      setAlerts("busy");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapidKey) });
      if (!(await saveCardPush(token, sub.toJSON(), locale))) throw new Error("recusado");
      setAlerts("on");
    } catch {
      setAlerts("off");
      setError(true);
    }
  }, [token, locale, vapidKey]);

  const turnOff = useCallback(async () => {
    setError(false);
    setAlerts("busy");
    try {
      const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
      if (sub) {
        await removeCardPush(token, sub.endpoint);
        await sub.unsubscribe();
      }
      setAlerts("off");
    } catch {
      setAlerts("on");
      setError(true);
    }
  }, [token]);

  const left = required - stamps;
  const steps = device === "ios" ? t.iosSteps : t.androidSteps;

  return (
    <div className="space-y-6">
      <header className="text-center">
        <p className="font-label text-[11px] tracking-[0.35em] text-gold uppercase">{brand}</p>
        <h1 className="mt-2 font-serif text-4xl font-light">{t.hello(name)}</h1>
      </header>

      <LoyaltyCard name={name} stamps={Math.min(stamps, required)} required={required} reward={reward} brand={brand} labels={labels} />

      <p className="text-center text-base" role="status">
        {left <= 0 ? t.ready(reward) : t.missing(left, reward)}
      </p>

      {/* página inteira e não <Link>: a agenda fica fora do âmbito do cartão */}
      <a href="/#agenda" className={`${button} bg-gold text-black hover:brightness-110`}>
        <CalendarCheck className="size-4" aria-hidden /> {t.book}
      </a>

      {device && (
        <section className={panel}>
          <h2 className="flex items-center gap-2 font-medium">
            <Smartphone className="size-4 text-gold" aria-hidden /> {t.install}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{t.installWhy}</p>
          {install ? (
            <button
              type="button"
              className={`${button} mt-4 border border-gold/50 hover:border-gold`}
              onClick={async () => {
                await install.prompt();
                await install.userChoice;
                setInstall(null); // o convite do browser só serve uma vez
              }}
            >
              {t.installButton}
            </button>
          ) : (
            <ol className="mt-4 space-y-3 text-sm">
              {steps.map((s, i) => (
                <li key={s} className="flex items-center gap-3">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full border border-gold/40 text-xs text-gold">{i + 1}</span>
                  <span className="flex-1">{s}</span>
                  {device === "ios" && i === 0 && <Share className="size-5 text-gold" aria-hidden />}
                </li>
              ))}
            </ol>
          )}
          {device === "ios" && <p className="mt-4 text-xs text-muted-foreground">{t.iosOther}</p>}
        </section>
      )}

      {alerts !== "hidden" && (
        <section className={panel}>
          <h2 className="flex items-center gap-2 font-medium">
            <BellRing className="size-4 text-gold" aria-hidden /> {t.alerts}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{alerts === "denied" ? t.alertsDenied : t.alertsWhy}</p>
          {(alerts === "off" || alerts === "busy") && (
            <button type="button" disabled={alerts === "busy"} onClick={turnOn} className={`${button} mt-4 border border-gold/50 hover:border-gold`}>
              {t.alertsOn}
            </button>
          )}
          {alerts === "on" && (
            <div className="mt-4 flex items-center justify-between text-sm">
              <span className="flex items-center gap-2 text-gold">
                <Check className="size-4" aria-hidden /> {t.alertsActive}
              </span>
              <button type="button" onClick={turnOff} className="min-h-11 px-2 text-muted-foreground underline underline-offset-4">
                {t.alertsOff}
              </button>
            </div>
          )}
          {error && (
            <p className="mt-3 text-sm text-red-300" role="alert">
              {t.error}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
