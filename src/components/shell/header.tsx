"use client";

import { LogOut } from "lucide-react";

import { Button } from "@/components/ui/button";
import { logout } from "@/lib/api";
import { useSession } from "@/lib/permissions";

export function Header(): React.JSX.Element {
  const { user, adminRoles } = useSession();
  return (
    <header className="flex items-center justify-between gap-3 border-b px-4 py-3 md:px-6">
      <div className="flex min-w-0 flex-col">
        <span className="truncate text-sm font-medium">{user?.name}</span>
        <ul className="flex flex-wrap gap-1" aria-label="Peran admin">
          {adminRoles.map((role) => (
            <li key={role} className="rounded bg-muted px-1.5 text-xs text-muted-foreground">
              {role}
            </li>
          ))}
        </ul>
      </div>
      <Button type="button" variant="outline" size="sm" onClick={() => void logout()}>
        <LogOut aria-hidden />
        Keluar
      </Button>
    </header>
  );
}
