export function ComingSoon({ title }: { title: string }): React.JSX.Element {
  return (
    <section className="flex flex-col gap-2">
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="text-sm text-muted-foreground">Segera hadir</p>
    </section>
  );
}
