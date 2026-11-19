"use client";

import { useEffect, useRef, type ReactNode } from "react";

export function ScrollReveal({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = ref.current;
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    if (!element || preference.matches || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        element.classList.add("is-revealed");
        observer.disconnect();
      }
    }, { threshold: 0.08 });
    // Only enable hiding after JS is active, and only for content below the viewport.
    if (element.getBoundingClientRect().top >= innerHeight) element.classList.add("reveal-ready");
    observer.observe(element);
    const onPreferenceChange = () => { if (preference.matches) element.classList.add("is-revealed"); };
    preference.addEventListener("change", onPreferenceChange);
    return () => { observer.disconnect(); preference.removeEventListener("change", onPreferenceChange); };
  }, []);
  return <div ref={ref} className={`scroll-reveal ${className}`}>{children}</div>;
}
