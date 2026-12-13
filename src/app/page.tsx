import Link from "next/link";
import { ArrowRight, BadgeCheck, FileText, Landmark, ShieldCheck, Users, Wallet } from "lucide-react";
import { loginPortals } from "@/server/auth/portals";
import styles from "./portals.module.css";

const icons = { shield: ShieldCheck, users: Users, wallet: Wallet, check: BadgeCheck, file: FileText, landmark: Landmark };

export default function PortalLanding() {
  return <div className={styles.page}>
    <header className={styles.header}><Link prefetch={false} className="landing-brand" href="/"><span>F</span>FLOW</Link><Link prefetch={false} href="/landing/support">Support</Link></header>
    <main className={styles.main}>
      <h1>Choose your portal</h1><p className={styles.intro}>Manage your college club&apos;s funds, events and reimbursements. Choose your assigned role.</p>
      <div className={styles.grid}>{loginPortals.filter(p => p.role !== "MEMBER").map(portal => {
        const Icon = icons[portal.icon];
        return <Link prefetch={false} key={portal.slug} className={styles.card} href={`/login/${portal.slug}`}>
          <Icon className={styles.icon} aria-hidden="true" size={38}/>
          <h2>{portal.title}</h2><p>{portal.description}</p>
          <strong>Continue to Sign In <ArrowRight size={15} aria-hidden="true"/></strong>
        </Link>;
      })}</div>
      <section className={styles.member}><div><h2>Member access</h2><p>Submit claims, track receipts and view your events.</p></div>
        <Link prefetch={false} href="/login/member">Member Sign In</Link><Link prefetch={false} href="/sign-up">Create Member Account</Link>
      </section>
    </main>
  </div>;
}
