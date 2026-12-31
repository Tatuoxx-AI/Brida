import { siteOrigin } from "@/lib/cartao";
import { qrPng } from "@/lib/qr";

export const dynamic = "force-dynamic";

/** QR do salão, para imprimir: é o mesmo para todas as clientes e só abre /cartao. */
export async function GET() {
  const png = await qrPng(`${await siteOrigin()}/cartao`, 1200);
  return new Response(new Uint8Array(png), {
    headers: { "Content-Type": "image/png", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });
}
