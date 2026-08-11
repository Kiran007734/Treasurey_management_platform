import "server-only";
import { withDb, withDbTransaction } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { dueTasks, schedulerJobType, taskScheduledFor, type ScheduledTask } from "./scheduler.service";

type OrganizationRow = { id: string };

export async function enqueueDueScheduledTasks(now = new Date()) {
  const organizations = await withDb((db) => delegate(db, "organization").findMany({ where: { deletedAt: null, status: { in: ["APPROVED", "ACTIVE"] } }, select: { id: true }, take: 10_000 })) as OrganizationRow[];
  const tasks = dueTasks(now);
  const created: Array<{ organizationId: string; task: ScheduledTask; jobId: string }> = [];
  for (const organization of organizations) {
    for (const task of tasks) {
      const scheduledFor = taskScheduledFor(task.task, now);
      const result = await withDbTransaction(async (db) => {
        const runs = delegate(db, "schedulerRun");
        const existing = await runs.findFirst({ where: { organizationId: organization.id, task: task.task, scheduledFor } }) as { id: string; jobId?: string | null } | null;
        if (existing) return null;
        const run = await runs.create({ data: { organizationId: organization.id, task: task.task, scheduledFor, status: "QUEUED" } }) as { id: string };
        const job = await delegate(db, "job").create({ data: { organizationId: organization.id, type: schedulerJobType(task.task), priority: task.task === "APPROVAL_REMINDER" || task.task === "BUDGET_CHECK" ? "HIGH" : "NORMAL", status: "QUEUED", payload: { scheduledTask: task.task, schedulerRunId: run.id, scheduledFor: scheduledFor.toISOString() } } }) as { id: string };
        await runs.update({ where: { id: run.id }, data: { jobId: job.id } });
        return { organizationId: organization.id, task: task.task, jobId: job.id };
      });
      if (result) created.push(result);
    }
  }
  return { checkedAt: now.toISOString(), organizations: organizations.length, tasks: tasks.map((task) => task.task), created };
}
