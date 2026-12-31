import type { Metadata } from "next";

// O cartão no telemóvel: sem cabeçalho, rodapé nem chat do site — só o cartão.
export const metadata: Metadata = { robots: { index: false, follow: false, nocache: true } };
export const dynamic = "force-dynamic";

export default function CartaoLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="dark min-h-dvh bg-background text-foreground">
      <main className="mx-auto max-w-md px-5 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(3rem,env(safe-area-inset-bottom))]">{children}</main>
    </div>
  );
}
