import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export type EncryptedValue = { version: number; iv: string; tag: string; ciphertext: string };

function keyBytes(key: string) {
  return createHash("sha256").update(key).digest();
}

export function encryptValue(plaintext: string, key: string, version = 1): EncryptedValue {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyBytes(key), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return { version, iv: iv.toString("base64url"), tag: cipher.getAuthTag().toString("base64url"), ciphertext: ciphertext.toString("base64url") };
}

export function decryptValue(value: EncryptedValue, key: string) {
  const decipher = createDecipheriv("aes-256-gcm", keyBytes(key), Buffer.from(value.iv, "base64url"));
  decipher.setAuthTag(Buffer.from(value.tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(value.ciphertext, "base64url")), decipher.final()]).toString("utf8");
}

export function rotateValue(value: EncryptedValue, oldKey: string, newKey: string, newVersion: number) {
  return encryptValue(decryptValue(value, oldKey), newKey, newVersion);
}

export function hashSecret(secret: string) {
  return createHash("sha256").update(secret).digest("hex");
}
