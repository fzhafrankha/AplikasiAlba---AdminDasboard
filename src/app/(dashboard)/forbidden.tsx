import { ForbiddenNotice } from "@/components/forbidden-notice";

// Plain component (not the experimental Next.js forbidden() convention): the shell renders it
// in place of an area the admin has no permission for.
export default function Forbidden(): React.JSX.Element {
  return <ForbiddenNotice />;
}
