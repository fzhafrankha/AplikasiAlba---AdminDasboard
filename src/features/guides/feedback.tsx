// Inline result of an action: error (role=alert) or success notice (role=status).
export function Feedback({ error, notice }: { error: string | null; notice: string | null }): React.JSX.Element | null {
  if (error !== null) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {error}
      </p>
    );
  }
  if (notice !== null) {
    return (
      <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">
        {notice}
      </p>
    );
  }
  return null;
}
