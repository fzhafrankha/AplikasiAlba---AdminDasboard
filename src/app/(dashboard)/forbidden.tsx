import Link from "next/link";

// Plain component (not the experimental Next.js forbidden() convention): the shell renders it
// in place of an area the admin has no permission for.
export default function Forbidden(): React.JSX.Element {
  return (
    <section role="alert" className="flex flex-col items-start gap-2">
      <h1 className="text-xl font-semibold">Tidak punya akses</h1>
      <p className="text-sm text-muted-foreground">
        Peran admin Anda tidak mencakup halaman ini. Hubungi super admin bila Anda memerlukannya.
      </p>
      <Link href="/overview" className="text-sm underline underline-offset-4">
        Kembali ke Ringkasan
      </Link>
    </section>
  );
}
