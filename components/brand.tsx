import Link from "next/link";
export function Brand({ compact = false }: { compact?: boolean }) {
  return <Link href="/" className={`brand${compact ? " brand-compact" : ""}`} aria-label="HelpPilot AI home"><span className="brand-symbol"><svg width="25" height="25" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 17 5-12 3 7 6-3-5 11-3-7-6 4Z" fill="currentColor" /></svg></span><span>helppilot<span className="brand-ai">AI</span></span></Link>;
}
