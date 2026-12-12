export function PageHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <header className="mb-6">
      <h1 className="font-serif text-3xl font-bold text-rose-900 sm:text-4xl">{title}</h1>
      <p className="mt-1 text-sm text-stone-500">{subtitle}</p>
    </header>
  );
}

export function Loading() {
  return (
    <div className="space-y-3" role="status" aria-label="Loading">
      <div className="h-24 animate-pulse rounded-2xl bg-stone-200/70" />
      <div className="h-40 animate-pulse rounded-2xl bg-stone-200/70" />
    </div>
  );
}
