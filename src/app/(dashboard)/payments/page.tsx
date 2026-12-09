import { Suspense } from "react";

import { PaymentsPage } from "@/features/payments/payments-page";

// useSearchParams (initial filters from the URL) needs a Suspense boundary for static rendering.
export default function Page(): React.JSX.Element {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Memuat pembayaran…</p>}>
      <PaymentsPage />
    </Suspense>
  );
}
