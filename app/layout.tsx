import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { SidebarProvider, SidebarInset, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/app-sidebar";
import { BotStatusIndicator } from "@/components/bot-status-indicator";
import { ThemeProvider } from "@/components/theme-provider";
import { ThemeToggle } from "@/components/theme-toggle";
import { ActiveBotProvider } from "@/hooks/use-active-bot";

export const metadata: Metadata = {
  title: "Copy Trade Bot",
  description: "Copy trading dashboard",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${GeistSans.variable} ${GeistMono.variable} antialiased`}>
        <ThemeProvider>
          <ActiveBotProvider>
            <SidebarProvider>
              <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:p-3 focus:bg-background focus:text-foreground focus:border focus:border-border">
                Skip to main content
              </a>
              <AppSidebar />
              <SidebarInset>
                <header className="sticky top-0 z-10 flex h-14 items-center gap-4 border-b border-border/50 bg-background/80 backdrop-blur-sm px-4 sm:px-6">
                  <SidebarTrigger className="text-muted-foreground" />
                  <div className="flex-1" />
                  <ThemeToggle />
                  <BotStatusIndicator />
                </header>
                <main id="main-content" className="flex-1 p-4 sm:p-6">{children}</main>
              </SidebarInset>
            </SidebarProvider>
            <Toaster />
          </ActiveBotProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
