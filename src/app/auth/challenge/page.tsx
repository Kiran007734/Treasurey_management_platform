import { FactorChallenge } from "@/components/flow/FactorChallenge";
import { getLoginPortal } from "@/server/auth/portals";

export default async function ChallengePage({
  searchParams,
}: {
  searchParams: Promise<{ method?:string; portal?: string | string[] }>;
}) {
  const { portal,method } = await searchParams;
  const selected = typeof portal === "string" ? getLoginPortal(portal) : undefined;
  return <FactorChallenge mailbox={method === 'mailbox'} portal={selected?.slug} />;
}
