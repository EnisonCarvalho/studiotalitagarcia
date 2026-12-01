// @vitest-environment node
import { describe, expect, it } from "vitest";
import { buildPushPayload } from "@block65/webcrypto-web-push";

describe("envio de aviso push", () => {
  it("gera uma mensagem criptografada e assinada para o aparelho", async () => {
    const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
    const b64 = (b: Uint8Array) => Buffer.from(b).toString("base64url");
    const vapidPair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
    const jwk = await crypto.subtle.exportKey("jwk", vapidPair.privateKey);
    const pub = new Uint8Array(await crypto.subtle.exportKey("raw", vapidPair.publicKey));
    const payload = await buildPushPayload(
      { data: { title: "Novo agendamento realizado" }, options: { ttl: 60 } },
      { endpoint: "https://push.example.com/abc", expirationTime: null, keys: { p256dh: b64(raw), auth: b64(crypto.getRandomValues(new Uint8Array(16))) } },
      { subject: "https://studiotalitagarcia.lovable.app", publicKey: b64(pub), privateKey: jwk.d! },
    );
    expect(payload.method).toMatch(/^post$/i);
    expect(payload.headers["content-encoding"]).toBe("aes128gcm");
    expect(payload.headers.authorization).toMatch(/^vapid t=/);
    expect(payload.body.byteLength).toBeGreaterThan(0);
  });
});
