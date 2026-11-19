"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Brand } from "../brand";
import { Icon, type IconName } from "../icon";
import { useDemo } from "./demo-provider";

const futureSections: { name: string; icon: IconName }[] = [
  { name: "Customers", icon: "users" },
  { name: "Knowledge Base", icon: "book" },
  { name: "Settings", icon: "settings" },
];

export function WorkspaceShell({ children }: { children: ReactNode }) {
  const { conversations, resetDemo } = useDemo();
  const pathname = usePathname();
  const openCount = conversations.filter(conversation => conversation.status === "open").length;

  return (
    <div className="workspace-shell">
      <a className="skip-link" href="#workspace-content">Skip to content</a>
      <aside className="workspace-sidebar">
        <Brand compact />
        <div className="workspace-label"><span className="workspace-monogram">S</span><span>Studio workspace<small>Demo environment</small></span></div>
        <nav aria-label="Workspace navigation">
          <Link href="/demo/inbox" aria-label="Inbox" className="workspace-nav-item current" aria-current={pathname === "/demo/inbox" ? "page" : undefined}>
            <Icon name="inbox" size={19} /><span>Inbox</span><span className="nav-count">{openCount}</span>
          </Link>
          {futureSections.map(section => (
            <div className="workspace-nav-item future" key={section.name}>
              <Icon name={section.icon} size={19} /><span>{section.name}</span><small>Soon</small>
              <span className="sr-only">Coming soon</span>
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <Link className="website-link" href="/" aria-label="Back to website"><Icon name="back" size={16} /><span>Back to website</span></Link>
          <div className="agent-profile"><span className="avatar peach">YO</span><span>You<small>Demo support agent</small></span><span className="presence-dot" /></div>
        </div>
      </aside>
      <div className="workspace-body">
        <header className="workspace-topbar">
          <div className="workspace-breadcrumb"><span className="desktop-workspace-label">Workspace <Icon name="chevron" size={13} /></span><Link href="/demo/inbox">Inbox</Link>{pathname !== "/demo/inbox" && <><Icon name="chevron" size={13} /><span>Conversation</span></>}</div>
          <div className="workspace-tools"><span className="demo-badge"><span className="presence-dot" /> Demo simulation</span><button className="reset-demo" onClick={resetDemo}><Icon name="reset" size={15} /><span>Reset demo</span></button><Link href="/" className="icon-button mobile-website" aria-label="HelpPilot home"><Icon name="home" size={19} /></Link></div>
        </header>
        <main id="workspace-content" className="workspace-content">{children}</main>
        <footer className="workspace-footer"><Icon name="info" size={14} /><span>Fictional customers. Replies stay in memory and reset on refresh. No live messaging or AI.</span></footer>
      </div>
    </div>
  );
}
