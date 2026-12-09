import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Root-level 404: plain server component, no session lookup.
export default function NotFound(): React.JSX.Element {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-4 text-center">
      <h1 className="text-2xl font-semibold">Halaman tidak ditemukan</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        Alamat yang Anda buka tidak ada atau sudah dipindahkan. Periksa kembali alamatnya, atau kembali ke dasbor.
      </p>
      <Link href="/overview" className={cn(buttonVariants())}>
        Ke Ikhtisar
      </Link>
    </main>
  );
}
