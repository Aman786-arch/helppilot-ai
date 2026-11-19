import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/server/auth/session";
import { signOut } from "@/app/auth-actions";
import "@/components/auth/auth.css";
export const dynamic = "force-dynamic";
export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/sign-in");
  return <div className="account-page"><header className="account-header"><Link className="brand" href="/">HelpPilot <span className="brand-ai">AI</span></Link><div className="account-user"><span>{user.email}</span><form action={signOut}><button className="button button-outline">Sign out</button></form></div></header>{children}</div>;
}
