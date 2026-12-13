"use client";
export default function ErrorPage() {
  return (
    <main className="route-message" role="alert">
      <h1>We couldn&apos;t open this page</h1>
      <p>Check your connection and try again.</p>
      <button type="button" className="button primary" onClick={() => window.location.reload()}>
        Reload page
      </button>
    </main>
  );
}
