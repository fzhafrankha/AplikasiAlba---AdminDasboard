export function PageSkeleton(): React.JSX.Element {
  return (
    <div role="status" aria-label="Memuat" className="flex flex-1 animate-pulse flex-col gap-4 p-4 md:p-6">
      <div className="h-8 w-48 max-w-full rounded bg-muted" />
      <div className="h-32 w-full rounded bg-muted" />
    </div>
  );
}
