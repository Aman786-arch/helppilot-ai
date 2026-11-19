/** Public navigation choices only; authentication is resolved by the server page. */
export function landingLinks(authenticated: boolean) {
  return {
    primaryHref: authenticated ? "/app" : "/sign-up",
    primaryLabel: authenticated ? "Open dashboard" : "Get started free",
    accountLinks: authenticated
      ? [{ href: "/app", label: "Dashboard" }]
      : [{ href: "/sign-in", label: "Sign in" }, { href: "/sign-up", label: "Get started" }],
  };
}
