"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Wallet, SlidersHorizontal, Bell } from "lucide-react";
import { cn } from "@/lib/utils";

const settingsNav = [
  {
    title: "Wallet",
    href: "/settings/wallet",
    icon: Wallet,
    description: "Wallet addresses",
  },
  {
    title: "Trading",
    href: "/settings/trading",
    icon: SlidersHorizontal,
    description: "Execution params",
  },
  {
    title: "Notifications",
    href: "/settings/notifications",
    icon: Bell,
    description: "Discord notifications",
  },
];

export default function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>

      <div className="flex gap-1 rounded-lg border border-border/50 bg-muted/30 p-1">
        {settingsNav.map((item) => {
          const isActive =
            pathname === item.href || pathname === `/settings` && item.href === "/settings/wallet";

          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "group relative flex flex-1 items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-all",
                isActive
                  ? "bg-background text-foreground shadow-sm ring-1 ring-border/50"
                  : "text-muted-foreground hover:text-foreground hover:bg-background/50"
              )}
            >
              <item.icon className={cn(
                "h-4 w-4 shrink-0 transition-colors",
                isActive
                  ? "text-foreground"
                  : "text-muted-foreground group-hover:text-foreground"
              )} />
              <div className="hidden sm:block">
                <div
                  className={cn(
                    "text-xs font-medium leading-none",
                    isActive && "text-foreground"
                  )}
                >
                  {item.title}
                </div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">
                  {item.description}
                </div>
              </div>
              <span className="sm:hidden text-xs font-medium">
                {item.title}
              </span>
            </Link>
          );
        })}
      </div>

      {children}
    </div>
  );
}
