// Prova a migração 009 (cartão no telemóvel) num PostgreSQL em WASM, sem tocar na base real.
// Uso: npm run db:check-009
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";

const db = await PGlite.create({ extensions: { btree_gist, pg_trgm } });
const ler = (f) => readFile(new URL(`./${f}`, import.meta.url), "utf8");
let falhas = 0;
const check = (cond, label, extra) => {
  if (!cond) falhas++;
  console.log(cond ? "  ✓" : "  ✗", label, cond ? "" : JSON.stringify(extra));
};
const rows = async (sql) => (await db.query(sql)).rows;

console.log("1) schema + seed + 009 outra vez");
for (const f of ["local-shim.sql", "schema.sql", "seed.sql", "migrations-009-cartao.sql", "migrations-009-cartao.sql"]) await db.exec(await ler(f));
check(true, "aplica sem erros, mesmo repetida");

const id = (n) => `00000000-0000-0000-0000-0000000009${n}`;
const [EQ, ANA, BIA, CLARA, DORA, EVA, FILA, GABI] = ["f1", "a1", "a2", "a3", "a4", "a5", "a6", "a7"].map(id);
await db.exec(`
  insert into public.profiles (id, role, name) values ('${EQ}', 'staff', 'Equipa');
  insert into public.profiles (id, role, name) values ('${ANA}','client','Ana'),('${BIA}','client','Bia'),('${CLARA}','client','Clara'),
    ('${DORA}','client','Dora'),('${EVA}','client','Eva'),('${FILA}','client','Fila'),('${GABI}','client','Gabi');
  insert into public.loyalty_cards (client_id, notified_stamps) select id, 0 from public.profiles where role = 'client';
  insert into public.card_push_subscriptions (client_id, endpoint, p256dh, auth)
    select id, 'https://web.push.apple.com/' || id, 'chave', 'auth' from public.profiles where role = 'client' and id <> '${BIA}';`);
const carimbo = (c, n) => db.exec(`insert into public.loyalty_transactions (client_id, points, reason) values ('${c}', ${n}, 'x')`);
let nAp = 0;
// marcação que começou há `dias` (negativo = no futuro)
const visita = (c, dias, estado) => {
  const ini = `now() - interval '${dias} days' + interval '${nAp++} minutes'`;
  return db.exec(`insert into public.appointments (client_id, staff_id, service_id, start_time, end_time, status)
    values ('${c}', '${EQ}', (select id from public.services limit 1), ${ini}, ${ini} + interval '40 seconds', '${estado}')`);
};

console.log("2) Aviso de carimbo");
await carimbo(ANA, 1);
await carimbo(BIA, 1);
let r = await rows(`select * from public.card_claim_stamp_notices('${ANA}')`);
check(r.length === 1 && r[0].before === 0 && r[0].after === 1, "ganhou um: 0 → 1", r);
r = await rows(`select * from public.card_claim_stamp_notices(null)`);
check(r.length === 0, "não repete, e quem não ligou os avisos fica de fora", r);
await carimbo(ANA, 9);
await carimbo(ANA, -10);
r = await rows(`select * from public.card_claim_stamp_notices(null)`);
check(r.length === 1 && r[0].before === 1 && r[0].after === 0, "a recolha geral apanha a troca do prémio", r);

console.log("3) Próxima marcação");
await visita(ANA, 40, "completed"); // sem ritmo conhecido: 35 dias
await visita(BIA, 40, "completed"); // sem avisos ligados
await visita(CLARA, 40, "completed");
await visita(CLARA, -3, "confirmed"); // já tem a próxima
for (const d of [70, 49, 28]) await visita(DORA, d, "completed"); // vem de 21 em 21 dias
await visita(EVA, 20, "completed"); // ainda é cedo
await visita(FILA, 40, "no_show"); // faltou: não é visita
await visita(GABI, 400, "completed"); // cliente antiga: não se incomoda
r = await rows(`select client_id from public.card_claim_rebook_notices()`);
const quem = r.map((x) => x.client_id).sort();
check(JSON.stringify(quem) === JSON.stringify([ANA, DORA]), "só quem já passou do seu ritmo e não tem marcação", quem);
r = await rows(`select client_id from public.card_claim_rebook_notices()`);
check(r.length === 0, "uma só pergunta por visita", r);
await db.exec(`update public.loyalty_cards set rebook_sent_at = now() - interval '45 days' where client_id = '${ANA}'`);
r = await rows(`select client_id from public.card_claim_rebook_notices()`);
check(r.length === 1 && r[0].client_id === ANA, "depois de uma visita nova volta a poder perguntar", r);

console.log("4) Permissões");
for (const papel of ["anon", "authenticated"]) {
  const [p] = await rows(`select has_table_privilege('${papel}','public.loyalty_cards','select') a, has_table_privilege('${papel}','public.card_push_subscriptions','select') b,
    has_function_privilege('${papel}','public.card_claim_stamp_notices(uuid)','execute') c, has_function_privilege('${papel}','public.card_claim_rebook_notices()','execute') d`);
  check(!p.a && !p.b && !p.c && !p.d, `${papel} não vê nem executa nada`, p);
}
r = await rows(`select confdeltype from pg_constraint where contype = 'f' and conrelid in ('public.loyalty_cards'::regclass, 'public.card_push_subscriptions'::regclass)`);
check(r.length === 2 && r.every((x) => x.confdeltype === "c"), "apagar a ficha leva o cartão e os aparelhos", r);

await db.close();
console.log(falhas ? `\n${falhas} falha(s)` : "\nTudo certo");
process.exit(falhas ? 1 : 0);
