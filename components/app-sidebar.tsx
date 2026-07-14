"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import { LayoutDashboard, History, Settings, Bell, FileText, Activity, Bot, Plus } from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarHeader,
  SidebarFooter,
} from "@/components/ui/sidebar";
import { useActiveBot } from "@/hooks/use-active-bot";

const navItems = [
  { title: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { title: "Trade History", href: "/trades", icon: History },
  { title: "Settings", href: "/settings", icon: Settings },
  { title: "Notifications", href: "/notifications", icon: Bell },
  { title: "API Docs", href: "/docs", icon: FileText },
];

export function AppSidebar() {
  const pathname = usePathname();
  const { bots, activeBot, setActiveBotId } = useActiveBot();

  return (
    <Sidebar>
      <SidebarHeader className="border-b border-sidebar-border px-5 py-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-muted">
            <Activity className="h-4 w-4 text-muted-foreground" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight text-sidebar-foreground">
              Copy Trade
            </div>
            <div className="text-[11px] font-mono uppercase tracking-widest text-muted-foreground">
              Bot Terminal
            </div>
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent className="px-2 py-3">
        <SidebarGroup>
          <SidebarGroupLabel className="text-[11px] font-mono uppercase tracking-widest text-muted-foreground px-3">
            Bots
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {bots.map((bot) => (
                <SidebarMenuItem key={bot.id}>
                  <SidebarMenuButton
                    isActive={activeBot?.id === bot.id}
                    onClick={() => setActiveBotId(bot.id)}
                    className={
                      activeBot?.id === bot.id
                        ? "bg-sidebar-accent text-sidebar-foreground font-medium"
                        : "text-muted-foreground hover:text-sidebar-foreground"
                    }
                  >
                    <Bot className="h-4 w-4" />
                    <span className="flex-1 truncate">{bot.name}</span>
                    <span
                      className={`h-2 w-2 rounded-full ${
                        bot.running ? "bg-success" : "bg-muted-foreground/30"
                      }`}
                    />
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  isActive={pathname === "/bots/new"}
                  className="text-muted-foreground hover:text-sidebar-foreground"
                >
                  <Link href="/bots/new">
                    <Plus className="h-4 w-4" />
                    <span>Add Bot</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel className="text-[11px] font-mono uppercase tracking-widest text-muted-foreground px-3">
            Navigation
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {navItems.map((item) => {
                const isActive =
                  pathname === item.href ||
                  (item.href === "/settings" && pathname.startsWith("/settings/"));
                return (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton
                      asChild
                      isActive={isActive}
                      className={
                        isActive
                          ? "bg-sidebar-accent text-sidebar-foreground font-medium"
                          : "text-muted-foreground hover:text-sidebar-foreground"
                      }
                    >
                      <Link href={item.href}>
                        <item.icon className="h-4 w-4" />
                        <span>{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border px-5 py-4">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-mono uppercase tracking-widest text-muted-foreground">
            v0.2.0
          </span>
          <div className="h-1.5 w-1.5 rounded-full bg-success" />
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
