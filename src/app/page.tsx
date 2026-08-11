import { createClerkRequestProvider } from "@/server/auth/clerk";
import Link from "next/link";
import { ArrowRight, BarChart3, CheckCircle2, ChevronRight, FileCheck, Landmark, Lock, Shield, Sparkles, Users } from "lucide-react";

export default async function LandingPage() {
  const session = await createClerkRequestProvider().getSession();
  const userId = session?.userId;

  return (
    <div className="landing-shell">
      <header className="landing-nav">
        <Link href="/" className="landing-brand"><span>F</span>FLOW</Link>
        <nav className="landing-nav-links">
          <Link href="#features">Features</Link>
          <Link href="#security">Security</Link>
          <Link href="#pricing">Pricing</Link>
          <Link href="/documentation">Docs</Link>
        </nav>
        <div className="landing-nav-actions">
          {userId ? (
            <a href="/login" className="landing-button">Go to Dashboard <ArrowRight size={14} /></a>
          ) : (
            <>
              <Link href="/login" className="landing-text-link">Sign in</Link>
              <a href="/login" className="landing-button">Go to Dashboard <ArrowRight size={14} /></a>
            </>
          )}
        </div>
      </header>

      <main>
        {/* HERO SECTION */}
        <section className="landing-hero">
          <div className="landing-hero-copy">
            <span className="landing-kicker">For Student Leaders</span>
            <h1>The financial operating system for student clubs.</h1>
            <p className="landing-hero-description">
              Secure treasury management, automated approvals, budget governance, reimbursements, sponsorship tracking, and audit-ready financial operations.
            </p>
            <div className="landing-hero-actions">
              {userId ? (
                <a href="/login" className="landing-button">Go to Dashboard <ArrowRight size={16} /></a>
              ) : (
                <>
                  <a href="/login" className="landing-button">Go to Dashboard <ArrowRight size={16} /></a>
                  <Link href="/login" className="landing-text-link">Sign in to your workspace <ArrowRight size={14} /></Link>
                </>
              )}
            </div>
            <div className="landing-proof">
              <span><Shield size={14} /> MFA Secured</span>
              <span><Lock size={14} /> Immutable Ledger</span>
              <span><FileCheck size={14} /> Audit Ready</span>
              <span><Users size={14} /> Role-Based Access</span>
              <span><Lock size={14} /> Encrypted Data</span>
              <span><Shield size={14} /> Multi-Tenant Security</span>
            </div>
          </div>
          
          <div className="landing-hero-visual">
            <div className="landing-orbit orbit-one"></div>
            <div className="landing-orbit orbit-two"></div>
            
            <div className="landing-preview">
              <div className="landing-preview-top">
                <div className="landing-preview-brand"><span>F</span> FLOW</div>
                <div className="landing-preview-status"><i></i> Secure session</div>
              </div>
              <div className="landing-preview-heading">
                <div>
                  <small>Available Balance</small>
                  <br />
                  <span>₹2,45,000</span>
                </div>
              </div>
              <div className="landing-preview-metrics">
                <article>
                  <small>Committed</small>
                  <strong>₹45,000</strong>
                  <span>+12%</span>
                </article>
                <article>
                  <small>Available</small>
                  <strong>₹2,00,000</strong>
                  <span className="amber">Action needed</span>
                </article>
              </div>
              <div className="landing-preview-chart">
                <div className="landing-preview-chart-head">
                  <span>Cash Flow</span>
                  <small>Last 6 months</small>
                </div>
                <div className="landing-preview-bars">
                  <i style={{ height: "40%" }}></i>
                  <i style={{ height: "70%" }}></i>
                  <i style={{ height: "50%" }}></i>
                  <i style={{ height: "90%" }}></i>
                  <i style={{ height: "60%" }}></i>
                  <i style={{ height: "100%" }}></i>
                </div>
                <div className="landing-preview-legend">
                  <span><i></i> Inflow</span>
                  <span><i></i> Outflow</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <div className="landing-trust-row">
          <strong>TRUSTED BY</strong>
          <span>Tech Society</span>
          <span>Debate Club</span>
          <span>Finance Association</span>
          <span>Robotics Team</span>
          <div className="landing-security-note"><Shield size={12}/> Bank-level encryption</div>
        </div>

        {/* FEATURES SECTION */}
        <section id="features" className="landing-feature-section">
          <div className="landing-section-heading">
            <div>
              <span className="landing-kicker">Core platform</span>
              <h2>Everything you need to <em>run your treasury</em></h2>
            </div>
            <p>From day-to-day transactions to end-of-year audits, FLOW has you covered.</p>
          </div>
          <div className="landing-feature-grid">
            <article>
              <div className="landing-feature-icon"><Landmark size={18} /></div>
              <h3>Treasury Management</h3>
              <p>Real-time visibility into your club's accounts, cash flow, and financial health.</p>
              <Link href="/signup">Learn more <ArrowRight size={12}/></Link>
            </article>
            <article>
              <div className="landing-feature-icon"><CheckCircle2 size={18} /></div>
              <h3>Approval Workflows</h3>
              <p>Multi-stage approval chains ensuring proper governance for every expense.</p>
              <Link href="/signup">Learn more <ArrowRight size={12}/></Link>
            </article>
            <article>
              <div className="landing-feature-icon"><BarChart3 size={18} /></div>
              <h3>Budget Governance</h3>
              <p>Allocate funds to events and categories with strict enforcement and tracking.</p>
              <Link href="/signup">Learn more <ArrowRight size={12}/></Link>
            </article>
            <article>
              <div className="landing-feature-icon"><Sparkles size={18} /></div>
              <h3>Event Finance</h3>
              <p>Manage event budgets, track ticket sales, and monitor event profitability.</p>
              <Link href="/signup">Learn more <ArrowRight size={12}/></Link>
            </article>
            <article>
              <div className="landing-feature-icon"><Users size={18} /></div>
              <h3>Sponsorship CRM</h3>
              <p>Track sponsor outreach, manage agreements, and collect payments efficiently.</p>
              <Link href="/signup">Learn more <ArrowRight size={12}/></Link>
            </article>
            <article>
              <div className="landing-feature-icon"><FileCheck size={18} /></div>
              <h3>Reimbursements</h3>
              <p>Streamlined process for members to submit, track, and receive reimbursements.</p>
              <Link href="/signup">Learn more <ArrowRight size={12}/></Link>
            </article>
            <article>
              <div className="landing-feature-icon"><BarChart3 size={18} /></div>
              <h3>Financial Reports</h3>
              <p>Generate audit-ready reports, balance sheets, and income statements instantly.</p>
              <Link href="/signup">Learn more <ArrowRight size={12}/></Link>
            </article>
            <article>
              <div className="landing-feature-icon"><Sparkles size={18} /></div>
              <h3>AI Insights</h3>
              <p>Automatically categorize transactions, predict shortfalls, and generate insights.</p>
              <Link href="/signup">Learn more <ArrowRight size={12}/></Link>
            </article>
          </div>
        </section>

        {/* HOW IT WORKS SECTION */}
        <section id="how-it-works" className="landing-feature-section" style={{ background: 'var(--surface-50)' }}>
          <div className="landing-section-heading">
            <div>
              <span className="landing-kicker">Simple Setup</span>
              <h2>How it works</h2>
            </div>
            <p>Get your club's finances organized in four simple steps.</p>
          </div>
          <div className="landing-feature-grid" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
            <article style={{ background: 'var(--surface-100)', boxShadow: 'none' }}>
              <div className="landing-feature-icon" style={{ background: 'var(--brand-primary)', color: 'white' }}>1</div>
              <h3>Register your organization</h3>
              <p>Create a secure workspace for your club in minutes.</p>
            </article>
            <article style={{ background: 'var(--surface-100)', boxShadow: 'none' }}>
              <div className="landing-feature-icon" style={{ background: 'var(--brand-primary)', color: 'white' }}>2</div>
              <h3>Invite members</h3>
              <p>Add your executive team with role-based access controls.</p>
            </article>
            <article style={{ background: 'var(--surface-100)', boxShadow: 'none' }}>
              <div className="landing-feature-icon" style={{ background: 'var(--brand-primary)', color: 'white' }}>3</div>
              <h3>Manage finances</h3>
              <p>Process transactions, approve budgets, and track spending.</p>
            </article>
            <article style={{ background: 'var(--surface-100)', boxShadow: 'none' }}>
              <div className="landing-feature-icon" style={{ background: 'var(--brand-primary)', color: 'white' }}>4</div>
              <h3>Generate reports</h3>
              <p>Export audit-ready financial statements with one click.</p>
            </article>
          </div>
        </section>

        {/* CTA */}
        <section className="landing-cta">
          <div>
            <span className="landing-kicker">Get started today</span>
            <h2>Run your student organization<br/>like a modern financial institution</h2>
          </div>
          <div>
            {userId ? (
              <a href="/login" className="landing-button">Go to Dashboard <ArrowRight size={14}/></a>
            ) : (
              <Link href="/signup" className="landing-button">Create organization <ArrowRight size={14}/></Link>
            )}
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-brand"><span>F</span>FLOW</div>
        <span>© {new Date().getFullYear()} FLOW Platform. All rights reserved.</span>
        <div>
          <Link href="#pricing">Pricing</Link>
          <Link href="#security">Security</Link>
          <Link href="/documentation">Documentation</Link>
          <Link href="/support">Support</Link>
          <Link href="/privacy">Privacy Policy</Link>
          <Link href="/terms">Terms of Service</Link>
        </div>
      </footer>
    </div>
  );
}
