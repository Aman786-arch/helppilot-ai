"use client";
import Link from "next/link";
export default function InboxError({ reset }: { reset: () => void }) { return <main className="account-dashboard"><h1>We couldn’t open the inbox.</h1><p>Please try again, or choose your workspace from the dashboard.</p><button className="button button-primary" onClick={reset}>Try again</button><Link className="button button-outline" href="/app">Workspace dashboard</Link></main>; }
