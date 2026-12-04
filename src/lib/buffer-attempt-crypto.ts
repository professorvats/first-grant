const encode = new TextEncoder();
const decode = new TextDecoder("utf-8", { fatal: true });
const namespace = "first-grant/buffer-connection/v1/";
function base64url(data: ArrayBuffer | Uint8Array) {
  return btoa(String.fromCharCode(...new Uint8Array(data)))
    .replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function bytes(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), ch => ch.charCodeAt(0));
}

export async function bufferAttemptKeys(apiKey: string) {
  const master = await crypto.subtle.importKey("raw", encode.encode(apiKey), "HKDF", false, ["deriveKey"]);
  const context = (purpose: string) => ({
    name: "HKDF", hash: "SHA-256", salt: encode.encode(namespace), info: encode.encode(purpose),
  });
  const [signer, sealer] = await Promise.all([
    crypto.subtle.deriveKey(context("identity-and-receipts"), master, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]),
    crypto.subtle.deriveKey(context("stored-result"), master, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]),
  ]);
  const signingInput = (values: string[]) => encode.encode(JSON.stringify(values));
  // The signature includes the encrypted receipt, binding all of its fields
  // (version, mode, expiry, user, account and auth config) to this exact attempt.
  const proof = (key: string, sealed: string) => signingInput(["status", key, sealed]);
  const binding = (key: string) => encode.encode(namespace + key);
  return {
    async identity(mode: string, version: string, uuid: string) {
      return base64url(await crypto.subtle.sign("HMAC", signer, signingInput(["attempt", mode, version, uuid])));
    },
    async seal(key: string, value: unknown) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: binding(key) }, sealer, encode.encode(JSON.stringify(value)));
      return base64url(iv) + "." + base64url(ciphertext);
    },
    async open<T>(key: string, sealed: string): Promise<T> {
      const [nonce, ciphertext] = sealed.split(".");
      const value = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(nonce), additionalData: binding(key) }, sealer, bytes(ciphertext));
      return JSON.parse(decode.decode(value)) as T;
    },
    async ticket(mode: "hosted" | "personal", key: string, sealed: string) {
      const signature = base64url(await crypto.subtle.sign("HMAC", signer, proof(key, sealed)));
      return [mode === "hosted" ? "h" : "p", key, signature].join(".");
    },
    async matches(key: string, sealed: string, signature: string) {
      const candidate = bytes(signature);
      // Reject alternative base64url encodings of the same MAC.
      return base64url(candidate) === signature && crypto.subtle.verify("HMAC", signer, candidate, proof(key, sealed));
    },
  };
}

export type AttemptKeys = Awaited<ReturnType<typeof bufferAttemptKeys>>;
