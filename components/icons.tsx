import { LayoutDashboard, FolderTree, LogOut, Package, Pencil, ShoppingBag, Store, Trash2 } from "lucide-react";

const icons = {
  home: LayoutDashboard,
  tag: FolderTree,
  box: Package,
  bag: ShoppingBag,
  store: Store,
  edit: Pencil,
  trash: Trash2,
  out: LogOut,
};

export type IconName = keyof typeof icons;

export function Icon({ name, className = "h-5 w-5" }: { name: IconName; className?: string }) {
  const Component = icons[name];
  return <Component className={className} aria-hidden="true" />;
}
