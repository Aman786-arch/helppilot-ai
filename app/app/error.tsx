"use client";
export default function WorkspaceError({ reset }: { reset: () => void }) { return <main className="account-dashboard"><h1>We couldn’t open your workspace.</h1><p>Please try again. If your session expired, sign in again.</p><button className="button button-primary" onClick={reset}>Try again</button><a className="button button-outline" href="/sign-in">Sign in</a></main>; }
