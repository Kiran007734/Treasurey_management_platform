import Link from "next/link";
import { PlatformAdminWorkspace } from "@/components/flow/PlatformAdminWorkspace";
export default function AdminAnalyticsPage() { return <><div style={{padding:"16px 24px 0"}}><Link className="button primary" href="/admin/integrity">Financial integrity</Link></div><PlatformAdminWorkspace view="analytics" description="Operational health and current workspace counts from platform records." /></>; }
