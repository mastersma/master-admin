const paths = {
  home: "M3 11.5 12 4l9 7.5M5 10v10h14V10M10 20v-6h4v6",
  tag: "M3 3h8l10 10-8 8L3 11V3Zm5 5h.01",
  box: "M12 3 4 7v10l8 4 8-4V7l-8-4Zm-8 4 8 4 8-4m-8 4v10",
  bag: "M5 8h14l-1 12H6L5 8Zm4 0V6a3 3 0 0 1 6 0v2",
  store: "M4 10v10h16V10M3 10l2-6h14l2 6H3Zm6 10v-5h6v5",
  edit: "M4 20h4L19 9l-4-4L4 16v4Zm9-13 4 4",
  trash: "M4 7h16M9 7V4h6v3m-9 0 1 13h10l1-13",
  out: "M15 4h4v16h-4M10 8l-4 4 4 4m-4-4h10",
};

export type IconName = keyof typeof paths;

export function Icon({ name, className = "h-5 w-5" }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}
