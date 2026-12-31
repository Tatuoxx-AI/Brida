/* eslint-disable @next/next/no-img-element -- o ImageResponse desenha a partir de SVG embutido */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { stampSvg, svgDataUri } from "@/lib/brand-icon";
import { cardByToken } from "@/lib/cartao";
import { CARD_TEXTS } from "@/lib/i18n/cartao";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GOLD = "#e0b659";
const letra = (f: string) => readFile(path.join(process.cwd(), "assets/letras", f));

/** Fotografia do cartão, para o agente enviar no WhatsApp. `?novo=1` põe em destaque o último carimbo. */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const card = await cardByToken((await params).token, "pt");
  if (!card) return new Response("Not found", { status: 404 });
  const [serif, sans] = await Promise.all([letra("cormorant-garamond-latin-500-normal.woff"), letra("jost-latin-400-normal.woff")]);
  const stamps = Math.min(card.stamps, card.required);
  const last = new URL(req.url).searchParams.get("novo") === "1" ? stamps - 1 : -1;
  const cols = card.required <= 10 ? 5 : 6;
  const cell = Math.floor(880 / cols);
  const size = Math.min(132, cell - 28);
  const full = stamps >= card.required;
  const t = CARD_TEXTS.pt;
  const small = { fontFamily: "Jost", fontSize: 26, letterSpacing: 8, color: GOLD } as const;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "space-between", background: "#0e0d0b", padding: "56px 48px", color: "#f7f1e6", fontFamily: "Cormorant" }}>
        <div style={{ ...small, fontSize: 28, display: "flex", textAlign: "center" }}>{card.brand.toUpperCase()}</div>
        <div style={{ width: 984, display: "flex", flexDirection: "column", borderRadius: 44, border: `3px solid ${full ? GOLD : "rgba(224,182,89,0.5)"}`, backgroundImage: "linear-gradient(135deg, #3a2f1c, #141210 60%)", padding: "44px 48px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={small}>CLIENTE</div>
              <div style={{ fontSize: 76, lineHeight: 1.1 }}>{card.firstName.slice(0, 18)}</div>
            </div>
            <div style={{ display: "flex", alignItems: "baseline" }}>
              <div style={{ fontFamily: "Jost", fontSize: 104, lineHeight: 1, color: GOLD }}>{String(stamps)}</div>
              <div style={{ fontFamily: "Jost", fontSize: 44, color: "#a39c90" }}>{`/${card.required}`}</div>
            </div>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", marginTop: 30 }}>
            {Array.from({ length: card.required }, (_, i) => (
              <div key={i} style={{ width: cell, height: size + 34, display: "flex", alignItems: "center", justifyContent: "center" }}>
                {i < stamps ? (
                  <div style={{ display: "flex", borderRadius: 26, transform: `rotate(${i % 2 ? 8 : -8}deg)`, ...(i === last ? { boxShadow: `0 0 46px 10px ${GOLD}` } : {}) }}>
                    <img src={svgDataUri(stampSvg())} width={size} height={size} alt="" />
                  </div>
                ) : (
                  <div style={{ width: size - 14, height: size - 14, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 999, border: "3px solid rgba(224,182,89,0.28)", fontFamily: "Jost", fontSize: 34, color: "rgba(224,182,89,0.35)" }}>{String(i + 1)}</div>
                )}
              </div>
            ))}
          </div>
        </div>
        <div style={{ fontSize: 46, lineHeight: 1.2, display: "flex", textAlign: "center", justifyContent: "center", maxWidth: 940 }}>
          {full ? `Cartão completo! Já tem: ${card.reward}` : t.missing(card.required - stamps, card.reward)}
        </div>
      </div>
    ),
    {
      width: 1080,
      height: 470 + 190 + Math.ceil(card.required / cols) * (size + 34) + 60,
      fonts: [
        { name: "Cormorant", data: serif, weight: 500 },
        { name: "Jost", data: sans, weight: 400 },
      ],
      headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" },
    },
  );
}
