import Link from "next/link";

export default function PrivacyPage() {
  return <main className="page-content"><div className="page-heading"><div><p className="eyebrow">FLOW policy</p><h1>Privacy policy</h1><p>FLOW keeps organization records tenant-scoped and limits personal data to the identity and access workflows required to operate the platform.</p></div></div><section className="workspace-card"><h2>Data handling</h2><p>Identity data is synchronized from the configured authentication provider. Financial, document, notification, and audit records remain scoped to the organization membership that grants access. Secret values are stored through environment configuration or encrypted integration credentials and are never rendered in the browser.</p><p>For local development, review the environment setup documentation before entering any private credentials.</p><Link className="button primary" href="/landing/documentation">Read setup documentation</Link></section></main>;
}
