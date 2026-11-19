import { isAuthConfigured } from "@/lib/server/auth/configuration";
import Link from "next/link";
import { headers } from "next/headers";
import { Brand } from "@/components/brand";
import { Icon, type IconName } from "@/components/icon";
import { ProductPreview } from "@/components/product-preview";
import { LandingNavigation } from "@/components/landing/landing-navigation";
import { ScrollReveal } from "@/components/landing/scroll-reveal";
import { landingLinks } from "@/lib/landing-links";
import "./landing.css";

const plannedFeatures: { icon: IconName; title: string; text: string }[] = [
  { icon: "book", title: "Knowledge that stays close", text: "A connected knowledge base, so helpful answers can start with the right information." },
  { icon: "users", title: "Better, together", text: "Shared context and team collaboration to make every handoff feel effortless." },
  { icon: "chart", title: "Insight into every interaction", text: "Customer analytics to understand what’s working and where support can get better." },
];

export const dynamic = "force-dynamic";

export default async function Home() {
  // No-cookie visitors need no auth SDK/database modules. Cookie presence is
  // only a loading optimization; the existing helper still verifies identity.
  // An auth outage falls back to public links; /app retains its own authorization.
  const showcase = process.env.NODE_ENV === "production" && !isAuthConfigured();
  const authenticated = !showcase && (await headers()).has("cookie")
    ? Boolean(await import("@/lib/server/auth/session").then(auth => auth.getAuthenticatedUser()).catch(() => null))
    : false;
  const { primaryHref, primaryLabel } = landingLinks(authenticated, showcase);
  return (
    <div className="marketing-site">
      <a href="#main" className="skip-link">Skip to content</a>
      <LandingNavigation authenticated={authenticated} showcase={showcase} />
      <main id="main">
        <section className="hero container" aria-labelledby="hero-title">
          <div className="hero-glow" aria-hidden="true" /><span className="hero-decoration" aria-hidden="true" />
          <div className="hero-content"><p className="hero-eyebrow"><span className="presence-dot" /> THOUGHTFUL AI. HUMAN SUPPORT.</p><h1 id="hero-title"><span>Less busywork.</span><span>More <em>happy</em></span><span><em>customers</em><span className="coral-period">.</span></span></h1><p className="hero-description">The AI-assisted customer support workspace that gives your team a head start—and every customer a human touch.</p><div className="hero-actions"><Link href={primaryHref} className="button button-primary">{primaryLabel} <Icon name="arrow" size={18} /></Link><Link href="/demo/inbox" className="button button-plain">Try live demo <Icon name="arrow" size={16} /></Link></div><p className="hero-note"><Icon name="check" size={14} /> No account needed to try the demo.</p></div>
          <ProductPreview />
        </section>
        <div className="principles container"><p>A fresh perspective on customer support.</p><div><span><Icon name="sparkles" size={16} /> AI with intention</span><span><Icon name="users" size={16} /> People in control</span><span><Icon name="inbox" size={16} /> Clarity by design</span></div></div>
        <section id="features" className="features-section container">
          <ScrollReveal><div className="section-heading"><div><p className="overline">LESS FRICTION. MORE CONNECTION.</p><h2>Everything you need.<br /><span>Room to do your best work.</span></h2></div><p>A focused inbox today. A thoughtful vision for what customer support can become.</p></div></ScrollReveal>
          <ScrollReveal className="current-features"><article className="inbox-feature feature-surface"><span className="feature-label">A CLEARER INBOX</span><h3>One conversation.<br />Your full attention.</h3><p>Find what matters, step into the conversation, and leave the clutter behind.</p><Link href="/demo/inbox" className="text-link">Find your focus <Icon name="arrow" size={16} /></Link><div className="feature-mini-list" aria-label="Illustrative inbox"><div><span className="avatar sage">JL</span><span><strong>Jamie Lee</strong><small>A little help with my workspace</small></span><span className="presence-dot" /></div><div><span className="avatar lavender">SC</span><span><strong>Sofia Chen</strong><small>Inviting my teammates</small></span><Icon name="chevron" size={15} /></div></div></article><div className="feature-side-stack"><article className="feature-surface ai-feature"><span className="feature-symbol"><Icon name="sparkles" size={23} /></span><div><span className="feature-label">A THOUGHTFUL HEAD START</span><h3>AI assists. You decide.</h3><p>Explore editable sample suggestions. Bring your judgment, your empathy, and your voice.</p><span className="feature-footnote">Prewritten suggestions in this demo</span></div></article><article className="feature-surface handoff-feature"><span className="feature-symbol coral"><Icon name="users" size={23} /></span><div><span className="feature-label">BUILT AROUND PEOPLE</span><h3>A human touch, always.</h3><p>Review the context, make a reply your own, and know when a conversation needs you.</p></div></article></div></ScrollReveal>
          <ScrollReveal><div className="roadmap-heading"><span>MORE TO LOOK FORWARD TO</span><span className="neutral-badge">Product roadmap · Not in this demo</span></div><div className="planned-features">{plannedFeatures.map(feature => <article key={feature.title}><Icon name={feature.icon} size={21} /><h3>{feature.title}</h3><p>{feature.text}</p><span className="planned-label">Planned</span></article>)}</div></ScrollReveal>
        </section>
        <section id="how-it-works" className="workflow-section"><div className="container"><ScrollReveal><div className="workflow-heading"><p className="overline">A MORE NATURAL WAY TO WORK</p><h2>From “can you help?”<br />to “all sorted.”</h2><p>Three simple steps. A better conversation on the other side.</p></div><ol className="workflow-steps">{[{ title: "Find your focus", text: "Search your inbox and open a conversation. One customer, one clear place to start.", icon: "inbox" }, { title: "Make it personal", text: "Review a sample suggestion or start fresh. The final word is always yours.", icon: "sparkles" }, { title: "Leave them smiling", text: "Add a demo reply, resolve the request, and move on with a little more breathing room.", icon: "check" }].map((step, index) => <li key={step.title}><div className="workflow-step-top"><span>0{index + 1}</span><Icon name={step.icon as IconName} size={21} /></div><h3>{step.title}</h3><p>{step.text}</p></li>)}</ol></ScrollReveal></div></section>
        <section className="closing-section container"><ScrollReveal><div className="closing-panel"><div><p className="overline">YOUR NEXT GREAT CONVERSATION STARTS HERE</p><h2>A happier inbox.<br />A more human experience.</h2><p>{showcase ? "Explore a simulated workspace with fictional conversations. No account needed." : "Create your workspace, or explore the demo at your own pace."}</p></div><div className="closing-action"><Link href={primaryHref} className="button button-dark">{primaryLabel} <Icon name="arrow" size={18} /></Link><span>The demo is always available &middot; No real messages sent</span></div><span className="closing-orbit" aria-hidden="true" /></div></ScrollReveal></section>
      </main>
      <footer className="site-footer container"><div><Brand /><p>A little intelligence. A lot of human.</p></div><nav aria-label="Footer navigation"><a href="#product">Product</a><a href="#features">Features</a><a href="#how-it-works">How it works</a><Link href="/demo/inbox">Explore demo <Icon name="arrow" size={13} /></Link></nav><div className="footer-bottom"><span>© {new Date().getFullYear()} HelpPilot AI</span><span>Phase 1 · An interactive product demo</span></div></footer>
    </div>
  );
}
