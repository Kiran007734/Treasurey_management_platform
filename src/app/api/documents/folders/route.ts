import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { writeAuditLog } from "@/server/audit/audit.service";

const folderInput = z.object({ name: z.string().trim().min(1).max(80).refine((value) => !/[\\/]/.test(value) && value !== "." && value !== "..", "Folder name cannot contain a path."), parentId: z.string().uuid().nullable().optional() });

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "documents:view" });
    return ok(await withDb((db) => delegate(db, "documentFolder").findMany({ where: { organizationId: context.organizationId }, orderBy: { path: "asc" } })));
  } catch (error) { return fail(error, 400); }
}

export async function POST(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "documents:upload" });
    const parsed = folderInput.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Folder details are invalid."), 422);
    let path = parsed.data.name;
    if (parsed.data.parentId) {
      const parent = await withDb((db) => delegate(db, "documentFolder").findFirst({ where: { id: parsed.data.parentId, organizationId: context.organizationId } }));
      if (!parent) return fail(new Error("Parent folder not found."), 404);
      path = String((parent as { path: string }).path) + "/" + parsed.data.name;
    }
    const folder = await withDb((db) => delegate(db, "documentFolder").create({ data: { organizationId: context.organizationId, createdBy: context.userId, parentId: parsed.data.parentId ?? null, name: parsed.data.name, path } }));
    await writeAuditLog(context, { resourceType: "DOCUMENT", resourceId: (folder as { id: string }).id, action: "DOCUMENT_FOLDER_CREATED", metadata: { name: parsed.data.name, parentId: parsed.data.parentId ?? null } });
    return ok(folder, { status: 201 });
  } catch (error) { return fail(error, 400); }
}
