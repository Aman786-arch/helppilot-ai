import Link from "next/link";
export default function InboxNotFound() { return <main className="account-dashboard"><h1>This conversation isn’t available.</h1><p>Check your workspace selection or return to your dashboard.</p><Link className="button button-primary" href="/app">Choose workspace</Link></main>; }
