'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, ListOrdered } from 'lucide-react';

// Orders ke title ke right me: ek click me saaf list <-> purani poori list
export default function OrdersViewToggle() {
  const old = useSearchParams().get('view') === 'old';
  const style =
    'inline-flex items-center gap-2 rounded-md border border-primary/30 bg-card px-3.5 py-2 text-sm font-medium text-primary shadow-sm transition-colors hover:bg-primary hover:text-primary-foreground';
  return old ? (
    <Link href="/admin/orders" className={style}>
      <ArrowLeft className="h-4 w-4" />
      Saaf list
    </Link>
  ) : (
    <Link href="/admin/orders?view=old" className={style}>
      <ListOrdered className="h-4 w-4" />
      Purani order list
    </Link>
  );
}
