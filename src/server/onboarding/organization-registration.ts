import { z } from "zod";
import { AppError } from "@/server/errors/AppError";

export const organizationRegistrationSchema = z.object({
  name: z.string().trim().min(3).max(120),
  institution: z.string().trim().min(2).max(160),
  city: z.string().trim().min(2).max(100),
  expectedAnnualActivity: z.enum(["small", "medium", "large"]),
  startingFocus: z.enum(["ledger", "events", "handover"]),
});

export type OrganizationRegistration = z.infer<typeof organizationRegistrationSchema>;

export function validateOrganizationRegistration(input: unknown): OrganizationRegistration {
  const parsed = organizationRegistrationSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "VALIDATION",
      "Organization registration details are invalid.",
      parsed.error.flatten(),
    );
  }
  return parsed.data;
}

export function organizationSlugBase(name: string) {
  const normalized = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return normalized || "organization";
}
