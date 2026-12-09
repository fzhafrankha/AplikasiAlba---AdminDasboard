import { formatMoney } from "@/lib/money";

export function Money({
  amount,
  currency,
  className,
}: {
  amount: string;
  currency: string;
  className?: string;
}): React.JSX.Element {
  return <span className={`whitespace-nowrap tabular-nums ${className ?? ""}`.trim()}>{formatMoney(amount, currency)}</span>;
}
