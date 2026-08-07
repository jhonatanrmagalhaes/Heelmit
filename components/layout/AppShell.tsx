import type { ReactNode } from "react";

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-bg">
      <main className="flex-1 flex flex-col min-h-0">{children}</main>
    </div>
  );
}
