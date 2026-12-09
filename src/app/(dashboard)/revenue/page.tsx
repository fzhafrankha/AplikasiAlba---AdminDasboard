import { Suspense } from "react";

import { RevenuePage } from "@/features/revenue/revenue-page";

export default function Page(): React.JSX.Element {
  // useSearchParams needs a Suspense boundary in the App Router.
  return (
    <Suspense fallback={null}>
      <RevenuePage />
    </Suspense>
  );
}
