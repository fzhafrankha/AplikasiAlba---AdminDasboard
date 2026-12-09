import { Suspense } from "react";

import { DocumentsPage } from "@/features/documents/documents-page";

// useSearchParams (initial filters) needs a Suspense boundary.
export default function Page(): React.JSX.Element {
  return (
    <Suspense fallback={null}>
      <DocumentsPage />
    </Suspense>
  );
}
