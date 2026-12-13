'use client';

import { useSearchParams } from 'next/navigation';
import { ArrowLeft, ListOrdered } from 'lucide-react';

// Orders ke title ke right me: ek click me saaf list <-> purani poori list.
// Server par nahi jata (window.history), isliye turant badalta hai.
export default function OrdersViewToggle() {
  const old = useSearchParams().get('view') === 'old';
  const go = () => {
    const p = new URLSearchParams(window.location.search);
    if (old) p.delete('view');
    else p.set('view', 'old');
    const qs = p.toString();
    window.history.pushState(null, '', qs ? `${window.location.pathname}?${qs}` : window.location.pathname);
  };
  return (
    <button
      type="button"
      onClick={go}
      className="inline-flex items-center gap-2 rounded-md border border-primary/30 bg-card px-3.5 py-2 text-sm font-medium text-primary shadow-sm transition-colors hover:bg-primary hover:text-primary-foreground"
    >
      {old ? <ArrowLeft className="h-4 w-4" /> : <ListOrdered className="h-4 w-4" />}
      {old ? 'Saaf list' : 'Purani order list'}
    </button>
  );
}
