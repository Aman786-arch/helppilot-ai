import Link from "next/link";
import type { ReactNode } from "react";
import "./auth.css";

export function AuthFrame({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return <div className="account-page"><header className="account-header"><Link className="brand" href="/">HelpPilot <span className="brand-ai">AI</span></Link><Link href="/demo/inbox">Explore the demo →</Link></header>
    <main className="account-main"><aside className="account-story"><span className="account-eyebrow">A little clarity. A lot more care.</span><h2>Good support starts with a place to call yours.</h2><p>Bring your team into one calm, focused workspace. Make room for the customers who count on you.</p><div className="account-story-note"><span aria-hidden="true">✦</span><p>Your real workspace stays separate from the fictional inbox demo.</p></div></aside>
      <section className="account-card" aria-labelledby="account-title"><span className="account-eyebrow">YOUR HELPPILOT WORKSPACE</span><h1 id="account-title">{title}</h1><p className="account-description">{description}</p>{children}</section></main><footer className="account-footer">Thoughtful support, from the very first conversation.</footer></div>;
}
