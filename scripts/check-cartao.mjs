// Prova o link pessoal do cartão e a lista de serviços de avisos aceites. Uso: npm run cartao:check
import { cardToken, isPushEndpoint, readCardToken } from "../lib/cartao-token.ts";

let falhas = 0;
const check = (cond, label) => {
  if (!cond) falhas++;
  console.log(cond ? "  ✓" : "  ✗", label);
};
const ID = "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b";
const t = cardToken(ID, 3, "segredo");
check(/^[A-Za-z0-9_-]{48}$/.test(t), "link curto e seguro num endereço");
check(cardToken(ID, 3, "segredo") === t, "sempre o mesmo link para a mesma cliente");
const lido = readCardToken(t, "segredo");
check(lido?.clientId === ID && lido.version === 3, "volta a dar a cliente e a versão");
check(readCardToken(t, "outro") === null, "outro segredo → recusado");
for (const i of [0, 10, 24, 30, 47]) {
  const mau = t.slice(0, i) + (t[i] === "A" ? "B" : "A") + t.slice(i + 1);
  check(readCardToken(mau, "segredo") === null, `letra ${i} trocada → recusado`);
}
for (const mau of ["", "x", t + "A", t.slice(1), "../" + t, "a".repeat(5000)]) check(readCardToken(mau, "segredo") === null, `lixo (${mau.length} letras) → recusado`);
for (const bom of ["https://web.push.apple.com/abc", "https://fcm.googleapis.com/fcm/send/x", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://wns2-par02p.notify.windows.com/w/?token=x"])
  check(isPushEndpoint(bom), `aceita ${new URL(bom).hostname}`);
for (const mau of ["http://web.push.apple.com/a", "https://localhost/a", "https://169.254.169.254/", "https://evilpush.apple.com.mau.pt/", "https://notify.windows.com.mau.pt/", "https://fcm.googleapis.com:8443/x", "https://a@fcm.googleapis.com/x", "https://127.0.0.1;.push.apple.com/x", "https://mau.pt\\.push.apple.com/x", " https://web.push.apple.com/a", "nada"])
  check(!isPushEndpoint(mau), `recusa ${mau}`);
console.log(falhas ? `\n${falhas} falha(s)` : "\nTudo certo");
process.exit(falhas ? 1 : 0);
