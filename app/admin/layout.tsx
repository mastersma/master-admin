import { Suspense } from "react";
import { AdminShell } from "@/components/admin-shell";
import { signOut } from "./actions";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense>
      <AdminShell signOut={signOut}>{children}</AdminShell>
    </Suspense>
  );
}
