import { AppError } from "@/server/errors/AppError";

export type DeviceRecord = { id: string; userId: string; name: string; browser?: string; os?: string; ipAddress?: string; location?: string; lastActiveAt: Date; trusted: boolean; revokedAt?: Date | null };

export function assertDeviceActive(device: DeviceRecord, userId: string) {
  if (device.userId !== userId || device.revokedAt) throw new AppError("UNAUTHENTICATED", "This device is no longer trusted.");
  return device;
}

export function revokeDevice(device: DeviceRecord, userId: string) {
  assertDeviceActive(device, userId);
  return { ...device, revokedAt: new Date(), trusted: false };
}
