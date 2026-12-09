import { Suspense } from "react";

import { UsersPage } from "@/features/users/users-page";

// useSearchParams needs a Suspense boundary for the static shell.
export default function Page(): React.JSX.Element {
  return (
    <Suspense fallback={null}>
      <UsersPage />
    </Suspense>
  );
}
