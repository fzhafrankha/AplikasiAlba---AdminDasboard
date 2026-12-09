import { Suspense } from "react";

import { PayoutsPage } from "@/features/payouts/payouts-page";

// useSearchParams (initial ?status= and ?tourguide_id= filters) needs a Suspense boundary.
export default function Page(): React.JSX.Element {
  return (
    <Suspense>
      <PayoutsPage />
    </Suspense>
  );
}
