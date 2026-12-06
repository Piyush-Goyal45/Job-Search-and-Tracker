import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

function cryptoKey() {
  const secret = process.env.SETTINGS_SECRET || process.env.SESSION_SECRET;
  if (!secret) throw new Error("Server secret is not configured");
  return createHash("sha256").update("apply-assistant:" + secret).digest();
}
export function encrypt(plain: string) {
  const iv = randomBytes(12); const c = createCipheriv("aes-256-gcm", cryptoKey(), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString("base64")).join(".");
}
export function decrypt(blob: string) {
  const [iv, tag, data] = blob.split(".").map((x) => Buffer.from(x, "base64"));
  const d = createDecipheriv("aes-256-gcm", cryptoKey(), iv); d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]).toString("utf8");
}
