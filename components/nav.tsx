"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./icons";

const links: { href: string; label: string; icon: IconName }[] = [
  { href: "/admin", label: "Dashboard", icon: "home" },
  { href: "/admin/products", label: "Products", icon: "box" },
  { href: "/admin/categories", label: "Categories", icon: "tag" },
  { href: "/admin/vendors", label: "Vendors", icon: "store" },
  { href: "/admin/sources", label: "Sources", icon: "bag" },
];

export function Nav({ mobile = false }: { mobile?: boolean }) {
  const pathname = usePathname();

  return links.map((l) => {
    const active = l.href === "/admin" ? pathname === l.href : pathname.startsWith(l.href);
    const style = mobile
      ? `flex flex-1 flex-col items-center gap-1 py-3 text-xs font-medium ${
          active ? "text-rose-800" : "text-stone-500"
        }`
      : `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
          active ? "bg-white/10 text-white" : "text-stone-400 hover:bg-white/5 hover:text-white"
        }`;
    return (
      <Link key={l.href} href={l.href} className={style} aria-current={active ? "page" : undefined}>
        <Icon name={l.icon} />
        {l.label}
      </Link>
    );
  });
}
