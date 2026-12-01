"use client";

import * as React from "react";
import {
  Bell,
  UserPlus,
  Receipt,
  Calendar,
  FileText,
  Boxes,
  Users,
  CheckCheck,
  Activity,
  Loader2,
} from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { ActivityLogItem, ActivityEntityType } from "@/lib/types";

function formatActivityTime(dateStr: string) {
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return "";
    
    // If today, show e.g. "05:34 pm"
    const now = new Date();
    const isToday =
      d.getDate() === now.getDate() &&
      d.getMonth() === now.getMonth() &&
      d.getFullYear() === now.getFullYear();

    if (isToday) {
      return d.toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      }).toLowerCase();
    }

    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).toLowerCase();
  } catch {
    return "";
  }
}

function getEntityIcon(type: ActivityEntityType) {
  switch (type) {
    case "customer":
      return <UserPlus className="size-4 text-blue-500" />;
    case "bill":
      return <Receipt className="size-4 text-emerald-500" />;
    case "appointment":
      return <Calendar className="size-4 text-purple-500" />;
    case "quotation":
      return <FileText className="size-4 text-amber-500" />;
    case "product":
    case "stock":
      return <Boxes className="size-4 text-cyan-500" />;
    case "team":
      return <Users className="size-4 text-indigo-500" />;
    default:
      return <Activity className="size-4 text-muted-foreground" />;
  }
}

const POLL_INTERVAL_MS = 120_000; // 2 minutes (only when tab is visible)
const MIN_VISIBILITY_REFETCH_MS = 60_000; // Avoid burst requests on rapid tab switches

export function NotificationBell() {
  const [open, setOpen] = React.useState(false);
  const [activities, setActivities] = React.useState<ActivityLogItem[]>([]);
  const [unreadCount, setUnreadCount] = React.useState(0);
  const [loading, setLoading] = React.useState(false);
  const [loadingList, setLoadingList] = React.useState(false);
  const [disabledBySetting, setDisabledBySetting] = React.useState(false);
  const lastFetchRef = React.useRef<number>(0);

  const fetchUnreadCount = React.useCallback(async () => {
    if (disabledBySetting) return;
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    try {
      lastFetchRef.current = Date.now();
      const res = await fetch("/api/activity?mode=count");
      if (res.ok) {
        const json = await res.json();
        if (json.disabled) {
          setDisabledBySetting(true);
          return;
        }
        setUnreadCount(json.unreadCount || 0);
      }
    } catch {
      // silent catch for poll
    }
  }, [disabledBySetting]);

  const fetchFullActivities = React.useCallback(async () => {
    setLoadingList(true);
    try {
      lastFetchRef.current = Date.now();
      const res = await fetch("/api/activity");
      if (res.ok) {
        const json = await res.json();
        if (json.disabled) {
          setDisabledBySetting(true);
          return null;
        }
        setActivities(json.activities || []);
        setUnreadCount(json.unreadCount || 0);
        return json;
      }
    } catch {
      // silent catch
    } finally {
      setLoadingList(false);
    }
    return null;
  }, []);

  // Poll lightweight unread count every 2 minutes, paused when tab is hidden
  React.useEffect(() => {
    if (disabledBySetting) return;

    fetchUnreadCount();
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchUnreadCount();
      }
    }, POLL_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastFetchRef.current >= MIN_VISIBILITY_REFETCH_MS
      ) {
        fetchUnreadCount();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [fetchUnreadCount, disabledBySetting]);

  async function handleMarkAllAsRead() {
    setLoading(true);
    try {
      const res = await fetch("/api/activity/read", { method: "POST" });
      if (res.ok) {
        setUnreadCount(0);
        setActivities((prev) => prev.map((item) => ({ ...item, is_unread: false })));
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }

  async function handleOpenChange(isOpen: boolean) {
    setOpen(isOpen);
    if (isOpen) {
      const hadUnread = unreadCount > 0;
      const json = await fetchFullActivities();
      if (hadUnread || (json && (json.unreadCount || 0) > 0)) {
        // Mark as read on server & clear badge after loading the list
        await fetch("/api/activity/read", { method: "POST" }).catch(() => {});
        setUnreadCount(0);
      }
    }
  }

  if (disabledBySetting) return null;

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          className="relative size-9 rounded-full border-muted-foreground/20 hover:bg-accent"
          aria-label="Recent activity notifications"
        >
          <Bell className="size-4 text-muted-foreground transition-colors group-hover:text-foreground" />
          {unreadCount > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex size-4 items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-destructive-foreground animate-in zoom-in-50">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-80 sm:w-96 p-0 shadow-xl border-border bg-popover rounded-xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b px-4 py-3 bg-muted/30">
          <div className="flex items-center gap-2">
            <h4 className="text-sm font-semibold text-foreground">Recent Activity</h4>
            <Badge variant="outline" className="gap-1 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20 text-[11px] font-medium py-0 px-2">
              <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" /> Live
            </Badge>
          </div>
          {unreadCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleMarkAllAsRead}
              disabled={loading}
              className="h-7 text-xs text-muted-foreground hover:text-foreground gap-1 px-2"
            >
              <CheckCheck className="size-3.5" /> Read all
            </Button>
          )}
        </div>

        {/* Notifications List */}
        <div className="max-h-[380px] overflow-y-auto divide-y divide-border/50">
          {loadingList && activities.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 px-4 text-center">
              <Loader2 className="size-6 animate-spin text-muted-foreground mb-2" />
              <p className="text-xs text-muted-foreground">Loading recent activity...</p>
            </div>
          ) : activities.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 px-4 text-center">
              <Bell className="size-8 text-muted-foreground/40 mb-2 stroke-[1.5]" />
              <p className="text-sm font-medium text-foreground">No activity recorded yet</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Team actions and system updates will appear here live.
              </p>
            </div>
          ) : (
            activities.map((item) => (
              <div
                key={item.id}
                className={`flex items-start gap-3 p-3.5 transition-colors hover:bg-muted/40 ${
                  item.is_unread ? "bg-primary/5 dark:bg-primary/10" : ""
                }`}
              >
                {/* Icon Container */}
                <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-background shadow-xs">
                  {getEntityIcon(item.entity_type)}
                </div>

                {/* Content */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground truncate">
                      {item.actor_name}
                    </span>
                    <span className="text-[11px] font-normal text-muted-foreground whitespace-nowrap">
                      {formatActivityTime(item.created_at)}
                    </span>
                  </div>

                  <p className="text-xs text-muted-foreground mt-0.5 leading-snug">
                    <span className="font-medium text-foreground/90">{item.action}</span>
                    {item.entity_label ? (
                      <span className="ml-1 text-muted-foreground/85">
                        → {item.entity_label}
                      </span>
                    ) : null}
                  </p>
                </div>

                {/* Unread Dot */}
                {item.is_unread && (
                  <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" />
                )}
              </div>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
