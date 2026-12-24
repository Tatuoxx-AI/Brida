// Prova a pergunta pós-serviço (POST /api/agente/marcacoes/<código>/presenca) contra um servidor LOCAL.
//
// 1) Com o servidor DESLIGADO (o PGlite só aceita um processo), criar a base descartável:
//      PGLITE_DIR=.data/pg-presenca node scripts/check-presenca.mjs semear
// 2) DATABASE_URL= PGLITE_DIR=.data/pg-presenca AGENT_API_KEY=dev npx next dev -p 3241
// 3) node scripts/check-presenca.mjs http://localhost:3241 dev
import { createHash, createHmac } from "node:crypto";
import { readFile, mkdir } from "node:fs/promises";

const [alvo = "", KEY = "dev"] = process.argv.slice(2);
const ANA = "+351910000911";
const RUI = "+351910000912";

if (alvo === "semear") {
  if (process.env.DATABASE_URL || !process.env.PGLITE_DIR) {
    console.error("Só para a base local: defina PGLITE_DIR e deixe DATABASE_URL vazia.");
    process.exit(1);
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { btree_gist } = await import("@electric-sql/pglite/contrib/btree_gist");
  const { pg_trgm } = await import("@electric-sql/pglite/contrib/pg_trgm");
  await mkdir(".data", { recursive: true });
  const db = await PGlite.create({ dataDir: process.env.PGLITE_DIR, extensions: { btree_gist, pg_trgm } });
  for (const f of ["local-shim.sql", "schema.sql", "seed.sql"]) await db.exec(await readFile(new URL(`../supabase/${f}`, import.meta.url), "utf8"));
  await db.exec(`
    insert into public.profiles (id, name, phone, role) values
      ('00000000-0000-0000-0000-0000000009a1', 'Ana Prova', '${ANA}', 'client'), ('00000000-0000-0000-0000-0000000009b1', 'Rui Prova', '${RUI}', 'client'),
      ('00000000-0000-0000-0000-0000000009f1', 'Equipa Prova', null, 'staff');
    insert into public.appointments (code, client_id, guest_name, guest_phone, staff_id, service_id, start_time, end_time, status)
    select v.code, v.cli::uuid, v.guest, v.tel, '00000000-0000-0000-0000-0000000009f1', (select id from public.services limit 1), now() + v.ini::interval, now() + v.ini::interval + interval '30 minutes', v.st::public.appointment_status
      from (values
        ('AAAA0001', '00000000-0000-0000-0000-0000000009a1', null, null, '-3 hours', 'confirmed'),
        ('AAAA0002', '00000000-0000-0000-0000-0000000009a1', null, null, '-4 hours', 'confirmed'),
        ('AAAA0003', '00000000-0000-0000-0000-0000000009a1', null, null, '3 hours', 'confirmed'),
        ('AAAA0004', '00000000-0000-0000-0000-0000000009a1', null, null, '-9 days', 'confirmed'),
        ('AAAA0005', '00000000-0000-0000-0000-0000000009a1', null, null, '-5 hours', 'no_show'),
        ('AAAA0006', '00000000-0000-0000-0000-0000000009a1', null, null, '-6 hours', 'cancelled'),
        ('AAAA0007', null, 'Sem Ficha', '+351910000913', '-7 hours', 'confirmed')) v(code, cli, guest, tel, ini, st);`);
  await db.close();
  console.log("base descartável pronta");
  process.exit(0);
}
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(alvo)) {
  console.error("Só corre contra localhost — escreve marcações de teste.");
  process.exit(1);
}

let falhas = 0;
const check = (cond, label, extra) => {
  if (!cond) falhas++;
  console.log(cond ? "  ✓" : "  ✗", label, cond ? "" : JSON.stringify(extra));
};
async function api(method, path, { phone = ANA, key = KEY, body } = {}) {
  const raw = body === undefined ? "" : JSON.stringify(body);
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = createHmac("sha256", key).update([ts, method, path, phone, createHash("sha256").update(raw).digest("hex")].join("\n")).digest("hex");
  const r = await fetch(alvo + path, { method, headers: { "content-type": "application/json", "x-agente-ts": ts, "x-cliente-telefone": phone, "x-agente-assinatura": sig }, body: raw || undefined });
  return { status: r.status, data: await r.json().catch(() => null) };
}
const presenca = (code, veio, o = {}) => api("POST", `/api/agente/marcacoes/${code}/presenca`, { body: { veio }, ...o });
const carimbos = async () => (await api("GET", "/api/agente/cliente")).data?.cartao?.carimbos;

let r = await api("GET", "/api/agente/lembretes", { phone: "" });
const l = Object.fromEntries((r.data?.marcacoes ?? []).map((m) => [m.codigo, m]));
check(l.AAAA0001?.ficha === true && Date.parse(l.AAAA0001.fim) - Date.parse(l.AAAA0001.inicio) === 1_800_000, "a lista traz o fim e se há ficha", l.AAAA0001);
check(l.AAAA0007?.ficha === false, "marcação de balcão: sem ficha", l.AAAA0007);
check(!l.AAAA0005 && !l.AAAA0006, "faltas e canceladas ficam de fora", Object.keys(l));

check((await presenca("AAAA0001", true, { key: "errada" })).status === 401, "assinatura errada → 401");
check((await presenca("AAAA0001", true, { phone: RUI })).status === 404, "outro telefone → 404");
check((await api("POST", "/api/agente/marcacoes/AAAA0001/presenca", { body: { veio: "sim" } })).status === 400, "resposta malformada → 400");
check((await carimbos()) === 0, "até aqui, zero carimbos");

r = await presenca("AAAA0001", true);
check(r.status === 200 && r.data.novo === true && (await carimbos()) === 1, "veio → concluída e 1 carimbo", r);
r = await presenca("AAAA0001", true);
check(r.status === 200 && r.data.novo === false && (await carimbos()) === 1, "repetir a resposta não dá outro carimbo", r);
check((await presenca("AAAA0001", false)).status === 409 && (await carimbos()) === 1, "concluída não volta a falta");
r = await presenca("AAAA0002", false);
check(r.status === 200 && r.data.estado === "no_show" && (await carimbos()) === 1, "não veio → falta, sem carimbo", r);
check((await presenca("AAAA0002", true)).status === 409, "falta não vira carimbo pela resposta");
check((await presenca("AAAA0003", true)).status === 409, "marcação futura → 409");
check((await presenca("AAAA0004", true)).status === 409, "terminada há mais de 7 dias → 409");
check((await presenca("AAAA0005", true)).status === 409, "falta marcada pela equipa manda");
check((await presenca("AAAA0006", true)).status === 409, "cancelada → 409");
check((await carimbos()) === 1, "no fim: 1 carimbo");
console.log(falhas ? `✗ ${falhas} falha(s)` : "✓ tudo certo");
process.exit(falhas ? 1 : 0);
