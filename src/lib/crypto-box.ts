import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

type Purpose = "settings" | "dot-queue";
function cryptoKey(purpose: Purpose) {
  const secret = purpose === "dot-queue" ? process.env.DOT_QUEUE_SECRET : process.env.SETTINGS_SECRET || process.env.SESSION_SECRET;
  if (!secret) throw new Error("Server secret is not configured");
  return createHash("sha256").update((purpose === "dot-queue" ? "dot-answer-queue:" : "apply-assistant:") + secret).digest();
}
export function encrypt(plain: string, purpose: Purpose = "settings") {
  const iv = randomBytes(12); const c = createCipheriv("aes-256-gcm", cryptoKey(purpose), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString("base64")).join(".");
}
export function decrypt(blob: string, purpose: Purpose = "settings") {
  const [iv, tag, data] = blob.split(".").map((x) => Buffer.from(x, "base64"));
  const d = createDecipheriv("aes-256-gcm", cryptoKey(purpose), iv); d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]).toString("utf8");
}
