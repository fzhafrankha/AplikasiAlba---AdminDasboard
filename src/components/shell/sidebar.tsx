"use client";

import { Menu } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { FEATURE_GROUPS, visibleFeatures } from "@/features/registry";
import { useSession } from "@/lib/permissions";

// Fixed column from md up; below that the navigation folds behind a menu button.
export function Sidebar(): React.JSX.Element {
  const pathname = usePathname();
  const { permissions } = useSession();
  const [open, setOpen] = useState(false);
  const visible = visibleFeatures((p) => permissions.has(p));

  return (
    <div className="border-b md:w-60 md:shrink-0 md:border-r md:border-b-0">
      <div className="flex items-center justify-between px-4 py-3 md:py-4 md:px-6">
        <span className="text-base font-semibold">Trevora Admin</span>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="md:hidden"
          aria-label="Menu"
          aria-expanded={open}
          aria-controls="menu-utama"
          onClick={() => setOpen((o) => !o)}
        >
          <Menu aria-hidden />
        </Button>
      </div>
      <nav id="menu-utama" aria-label="Menu utama" className={`${open ? "block" : "hidden"} px-2 pb-3 md:block`}>
        {FEATURE_GROUPS.map((group) => {
          const items = visible.filter((f) => f.group === group.id);
          if (items.length === 0) return null;
          return (
            <div key={group.id} className="mb-3">
              <p className="px-2 py-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{group.label}</p>
              <ul className="flex flex-col gap-0.5">
                {items.map((f) => {
                  const active = pathname === f.href || pathname.startsWith(`${f.href}/`);
                  return (
                    <li key={f.id}>
                      <Link
                        href={f.href}
                        aria-current={active ? "page" : undefined}
                        onClick={() => setOpen(false)}
                        className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted ${active ? "bg-muted font-medium" : ""}`}
                      >
                        <f.icon className="size-4 shrink-0" aria-hidden />
                        {f.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>
    </div>
  );
}
