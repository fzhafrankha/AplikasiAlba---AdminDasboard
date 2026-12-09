import { Suspense } from "react";

import { VisaPage } from "@/features/visa/visa-page";

// useSearchParams needs a Suspense boundary for the static shell.
export default function Page(): React.JSX.Element {
  return (
    <Suspense fallback={null}>
      <VisaPage />
    </Suspense>
  );
}
