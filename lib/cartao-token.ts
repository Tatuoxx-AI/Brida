import { createHmac, timingSafeEqual } from "node:crypto";

// Link pessoal do cartão: id da ficha + versão + assinatura, em 48 letras. Não se
// guarda em lado nenhum; anula-se subindo a versão na base. Só dá para VER o
// cartão (primeiro nome e carimbos) — não abre o perfil nem as marcações.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const mac = (body: Buffer, secret: string) => createHmac("sha256", `${secret}:cartao`).update(body).digest().subarray(0, 16);

export function cardToken(clientId: string, version: number, secret: string): string {
  if (!UUID.test(clientId)) throw new Error("ficha inválida");
  const body = Buffer.alloc(20);
  Buffer.from(clientId.replaceAll("-", ""), "hex").copy(body);
  body.writeUInt32BE(version, 16);
  return Buffer.concat([body, mac(body, secret)]).toString("base64url");
}

export function readCardToken(token: string, secret: string): { clientId: string; version: number } | null {
  if (!/^[A-Za-z0-9_-]{48}$/.test(token)) return null;
  const raw = Buffer.from(token, "base64url");
  const body = raw.subarray(0, 20);
  if (!timingSafeEqual(raw.subarray(20), mac(body, secret))) return null;
  const h = body.toString("hex", 0, 16);
  return { clientId: [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join("-"), version: body.readUInt32BE(16) };
}

const PUSH_HOSTS = ["push.apple.com", "fcm.googleapis.com", "push.services.mozilla.com", "notify.windows.com"];

/** O servidor envia pedidos para este endereço: só os serviços de avisos dos browsers. */
export function isPushEndpoint(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  // o web-push lê o endereço com o url.parse antigo, que corta o nome em ";" e afins:
  // só passa o que os dois leem da mesma maneira
  if (u.href !== raw || !/^[a-z0-9.-]+$/.test(u.hostname)) return false;
  return u.protocol === "https:" && !u.port && !u.username && !u.password && PUSH_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`));
}
