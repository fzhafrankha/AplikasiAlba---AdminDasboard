import { Suspense } from "react";

import { CatalogPage } from "@/features/catalog/catalog-page";

// useSearchParams needs a Suspense boundary for the static shell.
export default function Page(): React.JSX.Element {
  return (
    <Suspense fallback={null}>
      <CatalogPage />
    </Suspense>
  );
}
