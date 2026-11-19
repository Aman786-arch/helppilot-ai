"use client";

import Link from "next/link";
import { useState } from "react";
import { Brand } from "../brand";
import { Icon } from "../icon";
import { landingLinks } from "../../lib/landing-links";

export function LandingNavigation({ authenticated, showcase = false }: { authenticated: boolean; showcase?: boolean }) {
  const [open, setOpen] = useState(false);
  const { accountLinks } = landingLinks(authenticated, showcase);
  return (
    <header className="site-header container">
      <Brand />
      <nav className="desktop-navigation" aria-label="Main navigation"><a href="#product">Product</a><a href="#features">Features</a><a href="#how-it-works">How it works</a></nav>
      <div className="navigation-actions">
        {accountLinks.map(link => <Link key={link.href} className={link.href === "/sign-in" ? "landing-sign-in" : "button button-dark"} href={link.href}>{link.label}{link.href !== "/sign-in" && <Icon name="arrow" size={16} />}</Link>)}
        <button className="icon-button mobile-menu-toggle" aria-label={open ? "Close navigation" : "Open navigation"} aria-expanded={open} aria-controls="mobile-navigation" onClick={() => setOpen(current => !current)}><Icon name={open ? "close" : "menu"} /></button>
      </div>
      <nav id="mobile-navigation" className="mobile-navigation" aria-label="Mobile navigation" hidden={!open} onKeyDown={event => { if (event.key === "Escape") setOpen(false); }}>
        <a href="#product" onClick={() => setOpen(false)}>Product <Icon name="arrow" size={16} /></a><a href="#features" onClick={() => setOpen(false)}>Features <Icon name="arrow" size={16} /></a><a href="#how-it-works" onClick={() => setOpen(false)}>How it works <Icon name="arrow" size={16} /></a>
        {accountLinks.map(link => <Link key={link.href} href={link.href} onClick={() => setOpen(false)}>{link.label}<Icon name="arrow" size={16} /></Link>)}
      </nav>
    </header>
  );
}
