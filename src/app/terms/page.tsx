import Link from "next/link";

export default function TermsPage() {
  return <main className="page-content"><div className="page-heading"><div><p className="eyebrow">FLOW policy</p><h1>Terms of service</h1><p>FLOW is a governance workspace for organization finance. Access and financial actions remain subject to the organization’s approval policy and audit controls.</p></div></div><section className="workspace-card"><h2>Responsible use</h2><p>Only authorized members may access a workspace. Posted financial records are preserved, and corrections use governed approval or reversal workflows. External integrations remain pending until their provider connection is explicitly validated.</p><p>Do not use the local development environment for production data or enter credentials into source files.</p><Link className="button primary" href="/login">Sign in</Link></section></main>;
}
