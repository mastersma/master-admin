import { Suspense } from "react";
import { Icon } from "@/components/icons";
import { Nav } from "@/components/nav";
import { signOut } from "./actions";

function Brand() {
  return (
    <div className="flex items-center gap-3">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-rose-600 to-amber-500 text-sm font-bold text-white">
        M
      </span>
      <span className="font-semibold tracking-tight">Master Admin</span>
    </div>
  );
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen lg:pl-64">
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col bg-stone-950 p-4 text-white lg:flex">
        <div className="px-2 py-3">
          <Brand />
        </div>
        <nav className="mt-6 flex flex-1 flex-col gap-1">
          <Suspense>
            <Nav />
          </Suspense>
        </nav>
        <form action={signOut}>
          <button className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-stone-400 hover:bg-white/5 hover:text-white">
            <Icon name="out" /> Sign out
          </button>
        </form>
      </aside>

      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-stone-200 bg-white/90 px-4 py-3 backdrop-blur lg:hidden">
        <Brand />
        <form action={signOut}>
          <button aria-label="Sign out" className="rounded-lg p-2 text-stone-500">
            <Icon name="out" />
          </button>
        </form>
      </div>

      <main className="mx-auto max-w-6xl px-4 pb-28 pt-6 sm:px-8 lg:py-10">{children}</main>

      <nav className="fixed inset-x-0 bottom-0 z-10 flex border-t border-stone-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
        <Suspense>
          <Nav mobile />
        </Suspense>
      </nav>
    </div>
  );
}
