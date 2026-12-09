import { Suspense } from "react";

import { SupportPage } from "@/features/support/support-page";

// useSearchParams needs a Suspense boundary for the static shell.
export default function Page(): React.JSX.Element {
  return (
    <Suspense fallback={null}>
      <SupportPage />
    </Suspense>
  );
}
