"use client";

import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { NotificationCard, type Notification } from "@/components/notifications/notification-card";
import { useFetch } from "@/hooks/use-fetch";
import { usePagination } from "@/hooks/use-pagination";
import { useActiveBotApiPrefix } from "@/hooks/use-active-bot";
import { TablePagination } from "@/components/table-pagination";

export default function NotificationsPage() {
  const apiPrefix = useActiveBotApiPrefix();
  const { data: notifications, loading, refetch } = useFetch<Notification[]>({
    url: `${apiPrefix}/notifications`,
    pollInterval: 30000,
    errorMessage: "Failed to fetch notifications",
    transform: (data) => Array.isArray(data) ? data : (data as { notifications: Notification[] }).notifications || []
  });

  const {
    currentPage,
    totalPages,
    paginatedItems,
    setCurrentPage,
    goToPrevious,
    goToNext,
    isFirstPage,
    isLastPage
  } = usePagination(notifications || [], { itemsPerPage: 20 });

  const handleClearAll = async () => {
    try {
      const response = await fetch(`${apiPrefix}/notifications`, { method: "DELETE" });
      if (response.ok) {
        toast.success("All notifications cleared");
        refetch();
      } else {
        toast.error("Failed to clear notifications");
      }
    } catch (error) {
      console.error("Failed to clear notifications:", error);
      toast.error("Failed to clear notifications");
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-12 w-48" />
        <Card>
          <CardContent className="pt-6 space-y-4">
            {[...Array(10)].map((_, i) => (
              <div key={i} className="space-y-2">
                <Skeleton className="h-6 w-24" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-32" />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Notifications</h1>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="outline" disabled={(notifications?.length ?? 0) === 0}>
              Clear All
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Clear all notifications?</AlertDialogTitle>
              <AlertDialogDescription>
                This will permanently delete all {notifications?.length ?? 0} notifications. This action cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={handleClearAll}>Clear All</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>

      <Card>
        <CardContent className="pt-6">
          {paginatedItems.length === 0 ? (
            <p className="text-center text-muted-foreground py-8">No notifications</p>
          ) : (
            <>
              <div className="space-y-4">
                {paginatedItems.map((notification) => (
                  <NotificationCard key={notification.id} notification={notification} />
                ))}
              </div>
              <TablePagination
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={setCurrentPage}
                onPrevious={goToPrevious}
                onNext={goToNext}
                isFirstPage={isFirstPage}
                isLastPage={isLastPage}
              />
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
