import { AppError } from "@/server/errors/AppError";

export type MoneyInput = string | number | bigint;

/** Money is converted to integer minor units before arithmetic; no floating-point math is used. */
export function toMinorUnits(value: MoneyInput): bigint {
  if (typeof value === "bigint") return value;
  const raw = String(value).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) throw new AppError("VALIDATION", "Amount must be a positive currency value with up to two decimals.");
  const [whole, fraction = ""] = raw.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}

export function assertPositiveMoney(value: MoneyInput) {
  const minor = toMinorUnits(value);
  if (minor <= 0n) throw new AppError("VALIDATION", "Amount must be greater than zero.");
  return minor;
}

export function formatMinorUnits(value: bigint, currency = "INR") {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(Number(value) / 100);
}
