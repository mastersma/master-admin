"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import NotificationBell from "@/components/admin/notification-bell";
import { EyeOff, FolderTree, LayoutDashboard, LogOut, Menu, Package, ShoppingBasket, ShoppingCart, Truck, X } from "lucide-react";

const GROUPS = [
  { label: "Overview", items: [{ href: "/admin", label: "Dashboard", icon: LayoutDashboard }] },
  {
    label: "Catalog",
    items: [
      { href: "/admin/products", label: "Products", icon: Package },
      { href: "/admin/categories", label: "Categories", icon: FolderTree },
    ],
  },
  {
    label: "Sales",
    items: [
      { href: "/admin/orders", label: "Orders", icon: ShoppingCart },
      { href: "/admin/abandoned-carts", label: "Abandoned Carts", icon: ShoppingBasket },
    ],
  },
  {
    label: "Sourcing",
    items: [
      { href: "/admin/vendors", label: "Vendors", icon: Truck },
      { href: "/admin/sources", label: "Product Sources", icon: EyeOff },
    ],
  },
];

// Desktop par sidebar band (sirf icons) rehta hai, mouse le jane par (ya keyboard focus par) khulta hai.
// Ye class sirf band halat me text chhupati hai; mobile drawer par asar nahi (waha group/rail nahi hai).
const HIDE_WHEN_CLOSED = "transition-opacity group-[&:not(:hover):not(:has(:focus-visible))]/rail:opacity-0";

export function AdminShell({ children, signOut }: { children: ReactNode; signOut: () => Promise<void> }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  // Drawer khula ho to peeche ka page scroll na ho; Esc se band (link dabane par band ho hi jata hai)
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const all = GROUPS.flatMap((g) => g.items);
  const current = all.find((i) => (i.href === "/admin" ? pathname === i.href : pathname.startsWith(i.href)));

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 px-5 py-6 lg:px-3.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary font-serif text-base font-bold text-primary-foreground">
          M
        </div>
        <div className={`min-w-0 ${HIDE_WHEN_CLOSED}`}>
          <p className="truncate font-serif text-lg font-bold leading-tight text-primary">Master</p>
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">Admin</p>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto overflow-x-hidden px-3 pb-4">
        {GROUPS.map((group) => (
          <div key={group.label} className="mb-5">
            <p className={`mb-1.5 truncate px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/70 ${HIDE_WHEN_CLOSED}`}>
              {group.label}
            </p>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const active = item === current;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => setOpen(false)}
                      aria-current={active ? "page" : undefined}
                      className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2.5 text-left text-sm font-medium transition-colors lg:py-2 ${
                        active
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "text-foreground/80 hover:bg-accent hover:text-accent-foreground"
                      }`}
                    >
                      <item.icon className="h-4 w-4 shrink-0" />
                      <span className={`truncate ${HIDE_WHEN_CLOSED}`}>{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <form action={signOut} className="border-t border-border px-3 py-3">
        <button className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm font-medium text-destructive transition-colors hover:bg-destructive/10">
          <LogOut className="h-4 w-4 shrink-0" />
          <span className={`whitespace-nowrap ${HIDE_WHEN_CLOSED}`}>Log out</span>
        </button>
      </form>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-muted/40">
      {/* Page me sirf 4rem jagah leta hai; khulne par content ke upar aata hai, isliye table hilti nahi */}
      <aside className="relative z-40 hidden w-16 shrink-0 lg:block">
        <div className="group/rail sticky top-0 h-screen w-16 overflow-hidden border-r border-border bg-card transition-[width,box-shadow] duration-200 hover:w-64 hover:shadow-xl has-[:focus-visible]:w-64 has-[:focus-visible]:shadow-xl motion-reduce:transition-none">
          {sidebar}
        </div>
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} aria-hidden="true" />
          <aside className="absolute left-0 top-0 flex h-full w-[85%] max-w-72 flex-col bg-card pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] shadow-xl">
            <div className="flex justify-end px-3 pt-3">
              <button type="button" onClick={() => setOpen(false)} aria-label="Close menu"
                className="rounded-md p-2 text-muted-foreground hover:bg-accent">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="min-h-0 flex-1">{sidebar}</div>
          </aside>
        </div>
      )}

      <div className="flex w-full min-w-0 flex-1 flex-col overflow-x-clip">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-border bg-card/95 px-3 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] backdrop-blur sm:px-6 lg:hidden">
          <button type="button" onClick={() => setOpen(true)} aria-label="Open menu"
            className="-ml-1 rounded-md p-2.5 text-foreground hover:bg-accent">
            <Menu className="h-5 w-5" />
          </button>
          <p className="font-serif text-base font-bold text-primary">{current?.label ?? "Admin"}</p>
          <div className="ml-auto">
            <NotificationBell />
          </div>
        </header>
        <div className="sticky top-0 z-30 hidden justify-end border-b border-border bg-card/95 px-8 py-2 backdrop-blur lg:flex">
          <NotificationBell />
        </div>
        <main className="mx-auto w-full max-w-6xl has-[[data-wide]]:max-w-[110rem] flex-1 px-3 py-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
