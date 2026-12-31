import { cardClient } from "@/lib/cartao";

export const dynamic = "force-dynamic";

/** App instalável do cartão: cada cliente instala o seu, que abre logo no cartão dela. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!(await cardClient(token))) return new Response("Not found", { status: 404 });
  return Response.json(
    {
      id: "/cartao/",
      name: "Cartão Brida Coiffeur",
      short_name: "Cartão Brida",
      start_url: `/cartao/${token}`,
      scope: "/",
      display: "standalone",
      orientation: "portrait",
      background_color: "#141210",
      theme_color: "#141210",
      icons: [192, 512].map((s) => ({ src: `/icone-app/${s}`, sizes: `${s}x${s}`, type: "image/png", purpose: "any" })),
    },
    { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } },
  );
}
