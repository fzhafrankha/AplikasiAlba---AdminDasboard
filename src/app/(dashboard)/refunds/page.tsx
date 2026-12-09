import { Suspense } from "react";

import { RefundsPage } from "@/features/refunds/refunds-page";

// useSearchParams (initial ?status= filter) needs a Suspense boundary.
export default function Page(): React.JSX.Element {
  return (
    <Suspense>
      <RefundsPage />
    </Suspense>
  );
}
