import Link from "next/link";
import { ArrowRight, BarChart3, Check, FileCheck2, LockKeyhole, Sparkles, Users } from "lucide-react";

const featureCards = [
  { title: "Treasury, in one view", detail: "Balances, transactions, budgets, and events stay connected to the same verified ledger.", icon: BarChart3 },
  { title: "Approvals with context", detail: "Every decision carries its evidence, policy checks, and an immutable audit trail.", icon: FileCheck2 },
  { title: "Built for handover", detail: "Role-based access and guided controls make annual leadership transitions safer.", icon: Users },
];

export function LandingPage({ title, description }: { title: string; description: string }) {
  return (
    <main className="landing-shell">
      <nav className="landing-nav">
        <Link className="landing-brand" href="/landing/features"><span>F</span>FLOW</Link>
        <div className="landing-nav-links">
          <Link href="/landing/features">Platform</Link>
          <Link href="/landing/security">Security</Link>
          <Link href="/landing/pricing">Pricing</Link>
          <Link href="/landing/documentation">Docs</Link>
        </div>
        <div className="landing-nav-actions">
          <Link href="/login">Sign in</Link>
          <Link className="landing-button small" href="/signup">Get started <ArrowRight size={13} /></Link>
        </div>
      </nav>

      <section className="landing-hero">
        <div className="landing-hero-copy">
          <p className="landing-kicker"><Sparkles size={14} /> Financial operations for ambitious student clubs</p>
          <h1>{title}</h1>
          <p className="landing-hero-description">{description}</p>
          <div className="landing-hero-actions">
            <Link className="landing-button" href="/onboarding/register-club">Register your club <ArrowRight size={15} /></Link>
            <Link className="landing-text-link" href="/landing/documentation">See how FLOW works <ArrowRight size={14} /></Link>
          </div>
          <div className="landing-proof"><span><Check size={13} />Verified organizations</span><span><Check size={13} />Immutable records</span><span><Check size={13} />Guided handovers</span></div>
        </div>
        <div className="landing-hero-visual" aria-label="Illustrative FLOW dashboard preview using sample data">
          <div className="landing-orbit orbit-one" />
          <div className="landing-orbit orbit-two" />
          <div className="landing-preview">
            <div className="landing-preview-top"><span className="landing-preview-brand"><span>F</span> FLOW</span><span className="landing-preview-status"><i /> Illustrative sample data</span></div>
            <div className="landing-preview-heading"><span>Sample treasury workspace</span><small>Example data · Not a live account</small></div>
            <div className="landing-preview-metrics"><article><small>Available balance</small><strong>₹2,48,680</strong><span>↑ 12.8%</span></article><article><small>Pending approvals</small><strong>08</strong><span className="amber">2 urgent</span></article></div>
            <div className="landing-preview-chart"><div className="landing-preview-chart-head"><span>Cash flow</span><small>Last 30 days</small></div><div className="landing-preview-bars">{[35, 48, 42, 65, 51, 72, 55, 82, 68, 90, 76, 86].map((height, index) => <i key={index} style={{ height: String(height) + "%" }} />)}</div><div className="landing-preview-legend"><span><i />Income</span><span><i />Expenses</span></div></div>
          </div>
        </div>
      </section>

      <section className="landing-trust-row"><span>Trusted operating principles</span><strong>Clear records</strong><strong>Shared accountability</strong><strong>Confident handover</strong><span className="landing-security-note"><LockKeyhole size={13} /> Security-first by design</span></section>

      <section className="landing-feature-section">
        <div className="landing-section-heading"><p className="landing-kicker">The FLOW system</p><h2>Less spreadsheet archaeology.<br /><em>More confident decisions.</em></h2><p>One calm, deliberate workspace for the people who keep a student organization moving.</p></div>
        <div className="landing-feature-grid">{featureCards.map((feature) => { const FeatureIcon = feature.icon; return <article key={feature.title}><span className="landing-feature-icon"><FeatureIcon size={19} /></span><h3>{feature.title}</h3><p>{feature.detail}</p><Link href="/landing/features">Explore capability <ArrowRight size={13} /></Link></article>; })}</div>
      </section>

      <section className="landing-cta"><div><p className="landing-kicker">Ready when your team is</p><h2>Give your next treasurer<br />a clearer starting point.</h2></div><Link className="landing-button" href="/onboarding/register-club">Create a workspace <ArrowRight size={15} /></Link></section>
      <footer className="landing-footer"><Link className="landing-brand" href="/landing/features"><span>F</span>FLOW</Link><span>Financial clarity for student organizations.</span><div><Link href="/landing/security">Security</Link><Link href="/landing/support">Support</Link><Link href="/login">Sign in</Link></div></footer>
    </main>
  );
}
