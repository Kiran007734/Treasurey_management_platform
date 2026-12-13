import Link from "next/link";
export default function Missing() {
  return (
    <main className="route-message">
      <span className="brand-mark">F</span>
      <h1>Page unavailable</h1>
      <p>This page is missing or unavailable in your workspace.</p>
      <Link className="button primary" href="/">
        Choose a portal
      </Link>
    </main>
  );
}
