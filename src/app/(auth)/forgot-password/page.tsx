import type { Metadata } from "next";

import { ForgotForm } from "@/features/auth/forgot-form";

export const metadata: Metadata = { title: "Lupa kata sandi | Trevora Admin" };

export default function ForgotPasswordPage(): React.JSX.Element {
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <ForgotForm />
    </main>
  );
}
