import { type NextRequest } from "next/server";
import { createHash } from "node:crypto";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { getDb } from "@/server/db/client";
import { books } from "@/server/accounting/posting";
import { createTreasuryTransaction } from "@/server/treasury/treasury.service";
import { writeAuditLog } from "@/server/audit/audit.service";

const receiptInput=z.object({receiptAmount:z.string(),accountId:z.string().uuid(),referenceNumber:z.string().trim().min(8).max(80)});
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const context=await requireApiContext(request,{permission:"sponsorships:manage"});
    const {id}=await params;
    const {receiptAmount,accountId,referenceNumber}=receiptInput.parse(await request.json());
    const sponsorship=await books(getDb()).sponsorship.findFirstOrThrow({where:{id,organizationId:context.organizationId}});
    const key=createHash("sha256").update(id+":"+referenceNumber).digest("hex");
    const {transaction,replayed}=await createTreasuryTransaction(context,{
      type:"SPONSORSHIP_RECEIPT",accountId,referenceNumber,amount:receiptAmount,
      category:"Sponsorship",description:"Sponsor receipt "+referenceNumber,linkedSponsorshipId:id,
      linkedEventId:sponsorship.eventId??undefined,transactionDate:new Date().toISOString().slice(0,10)
    },key);
    if(!replayed) await writeAuditLog(context,{resourceType:"TRANSACTION",resourceId:(transaction as {id:string}).id,action:"TRANSACTION_CREATED"});
    return ok(transaction,{status:replayed?200:201});
  } catch(error) {return fail(error,400);}
}
