import { createHash, createHmac } from "node:crypto";

export type S3Configuration = { endpoint: string; region: string; bucket: string; accessKeyId: string; secretAccessKey: string };
export type PresignedObjectRequest = { url: string; headers: Record<string, string>; expiresAt: number };

function encodeRfc3986(value: string) {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) => "%" + character.charCodeAt(0).toString(16).toUpperCase());
}

function hmac(key: Buffer | string, value: string) {
  return createHmac("sha256", key).update(value, "utf8").digest();
}

function hash(value: string) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function amzDate(now: Date) {
  return now.toISOString().replace(/[:-]|\.\d{3}/g, "");
}

function dateStamp(now: Date) {
  return amzDate(now).slice(0, 8);
}

function canonicalUri(endpoint: URL, bucket: string, storageKey: string) {
  return "/" + [...endpoint.pathname.split("/"), bucket, ...storageKey.split("/")].filter(Boolean).map(encodeRfc3986).join("/");
}

function signingKey(secretAccessKey: string, date: string, region: string) {
  const dateKey = hmac("AWS4" + secretAccessKey, date);
  const regionKey = hmac(dateKey, region);
  const serviceKey = hmac(regionKey, "s3");
  return hmac(serviceKey, "aws4_request");
}

export function s3ConfigurationFromEnvironment(source: NodeJS.ProcessEnv = process.env): S3Configuration | undefined {
  const endpoint = source.S3_ENDPOINT;
  const region = source.S3_REGION;
  const bucket = source.S3_BUCKET;
  const accessKeyId = source.S3_ACCESS_KEY_ID;
  const secretAccessKey = source.S3_SECRET_ACCESS_KEY;
  if (!endpoint || !region || !bucket || !accessKeyId || !secretAccessKey) return undefined;
  return { endpoint, region, bucket, accessKeyId, secretAccessKey };
}

export function createPresignedS3Request(input: { configuration: S3Configuration; method: "GET" | "PUT"; storageKey: string; contentType?: string; checksumSha256?: string; expiresInSeconds?: number; now?: Date }): PresignedObjectRequest {
  const endpoint = new URL(input.configuration.endpoint);
  if (!/^https?:$/.test(endpoint.protocol)) throw new Error("S3 endpoint must use HTTP or HTTPS.");
  const now = input.now ?? new Date();
  const expiresInSeconds = Math.max(60, Math.min(900, input.expiresInSeconds ?? 300));
  const requestDate = amzDate(now);
  const date = dateStamp(now);
  const credentialScope = `${date}/${input.configuration.region}/s3/aws4_request`;
  const headers = { host: endpoint.host, ...(input.contentType ? { "content-type": input.contentType } : {}), ...(input.checksumSha256 ? { "x-amz-meta-sha256": input.checksumSha256 } : {}) };
  const signedHeaders = Object.keys(headers).sort().join(";");
  const canonicalHeaders = Object.entries(headers).sort(([left], [right]) => left.localeCompare(right)).map(([key, value]) => `${key}:${value}\n`).join("");
  const query = new Map<string, string>([
    ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
    ["X-Amz-Credential", `${input.configuration.accessKeyId}/${credentialScope}`],
    ["X-Amz-Date", requestDate],
    ["X-Amz-Expires", String(expiresInSeconds)],
    ["X-Amz-SignedHeaders", signedHeaders],
  ]);
  const canonicalQuery = [...query.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([key, value]) => `${encodeRfc3986(key)}=${encodeRfc3986(value)}`).join("&");
  const payloadHash = "UNSIGNED-PAYLOAD";
  const uri = canonicalUri(endpoint, input.configuration.bucket, input.storageKey);
  const canonicalRequest = [input.method, uri, canonicalQuery, canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const stringToSign = ["AWS4-HMAC-SHA256", requestDate, credentialScope, hash(canonicalRequest)].join("\n");
  const signature = createHmac("sha256", signingKey(input.configuration.secretAccessKey, date, input.configuration.region)).update(stringToSign, "utf8").digest("hex");
  const url = `${endpoint.origin}${uri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
  return { url, headers: { ...(input.contentType ? { "content-type": input.contentType } : {}), ...(input.checksumSha256 ? { "x-amz-meta-sha256": input.checksumSha256 } : {}) }, expiresAt: now.getTime() + expiresInSeconds * 1000 };
}

export function presignDocumentUpload(configuration: S3Configuration, storageKey: string, mimeType: string, checksumSha256?: string, now?: Date) {
  return createPresignedS3Request({ configuration, method: "PUT", storageKey, contentType: mimeType, checksumSha256, now });
}

export function presignDocumentDownload(configuration: S3Configuration, storageKey: string, now?: Date) {
  return createPresignedS3Request({ configuration, method: "GET", storageKey, now });
}
