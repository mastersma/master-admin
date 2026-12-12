import Link from "next/link";

const links = [
  { href: "/admin", label: "Stores" },
  { href: "/admin/categories", label: "Categories" },
  { href: "/admin/products", label: "Products" },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <nav className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-3xl gap-6 px-4 py-3 text-sm font-medium">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="text-stone-600 hover:text-stone-900">
              {l.label}
            </Link>
          ))}
        </div>
      </nav>
      {children}
    </>
  );
}
