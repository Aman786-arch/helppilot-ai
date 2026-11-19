import type { ReactNode } from "react";
import { DemoProvider } from "@/components/inbox/demo-provider";
import { WorkspaceShell } from "@/components/inbox/workspace-shell";
import "./workspace.css";

export default function DemoLayout({ children }: { children: ReactNode }) {
  return <DemoProvider><WorkspaceShell>{children}</WorkspaceShell></DemoProvider>;
}
