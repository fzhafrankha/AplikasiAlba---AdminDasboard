import { Suspense } from "react";

import { BookingsPage } from "@/features/bookings/bookings-page";

// useSearchParams (initial filters) needs a Suspense boundary.
export default function Page(): React.JSX.Element {
  return (
    <Suspense fallback={null}>
      <BookingsPage />
    </Suspense>
  );
}
