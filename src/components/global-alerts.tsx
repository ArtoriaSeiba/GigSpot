"use client";

import { useState, useEffect } from "react";
import { bandRoleLabel } from "@/lib/utils";
import { motion, AnimatePresence } from "framer-motion";
import { Bell, CheckCheck, X, ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { workspaceErrorMessage, workspaceMutation } from "@/lib/workspace-requests";

type Invite = {
  id: string;
  band: { name: string };
  role: string;
};

type NotificationItem = {
  id: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
};

const notificationLabels: Record<string, string> = {
  "Removed from Band": "Removed From Band",
};

function displayNotificationTitle(title: string) {
  const separator = title.indexOf(":");
  const label = separator === -1 ? title : title.slice(0, separator);
  if (!Object.hasOwn(notificationLabels, label)) return title;
  return separator === -1 ? notificationLabels[label] : notificationLabels[label] + title.slice(separator);
}

function getNotificationHref(notif: NotificationItem): string {
  const title = notif.title.toLowerCase();
  if (title.startsWith("new gig:")) return "/dashboard/gigs";
  const text = title.split(":")[0];
  if (/\b(finance|paid|payout|expense|payment)\b/.test(text)) return "/dashboard/finances";
  if (text.includes("task")) return "/dashboard/tasks";
  if (text.includes("gig") || text.includes("setlist") || text.includes("schedule")) return "/dashboard/gigs";
  if (text.includes("gear") || text.includes("equipment")) return "/dashboard/gear";
  if (text.includes("band") || text.includes("role") || text.includes("member")) return "/dashboard/band";
  return "/dashboard";
}

export function GlobalAlerts() {
  const router = useRouter();
  const [invites, setInvites] = useState<Invite[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    Promise.all([fetch("/api/invites", options), fetch("/api/notifications", options)])
      .then(async ([invRes, notifRes]) => {
        const [invites, notifications] = await Promise.all([
          invRes.ok ? invRes.json() : [],
          notifRes.ok ? notifRes.json() : [],
        ]);
        if (!controller.signal.aborted) {
          setInvites(Array.isArray(invites) ? invites : []);
          setNotifications(Array.isArray(notifications) ? notifications : []);
        }
      }).catch((error) => {
        if (!controller.signal.aborted) console.error(error);
      });
    return () => controller.abort();
  }, []);

  const markNotificationRead = async (notifId: string) => {
    try {
      await workspaceMutation("/api/notifications", "PATCH", { notifId }, "Could not dismiss the alert. Try again.");
      setNotifications((prev) => prev.filter((n) => n.id !== notifId));
    } catch (error) {
      toast.error(workspaceErrorMessage(error, "Could not dismiss the alert. Try again."));
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await workspaceMutation("/api/notifications", "PATCH", { markAll: true }, "Could not dismiss the alerts. Try again.");
      setNotifications([]);
    } catch (error) {
      toast.error(workspaceErrorMessage(error, "Could not dismiss the alerts. Try again."));
    }
  };

  const handleNotificationClick = async (notif: NotificationItem) => {
    const href = getNotificationHref(notif);
    await markNotificationRead(notif.id);
    router.push(href);
  };

  const handleInviteResponse = async (inviteId: string, action: "accept" | "decline") => {
    try {
      await workspaceMutation("/api/invites", "POST", { inviteId, action }, "Could not respond to the invite. Try again.");
      setInvites((prev) => prev.filter((inv) => inv.id !== inviteId));
      if (action === "accept") window.location.reload();
    } catch (error) {
      toast.error(workspaceErrorMessage(error, "Could not respond to the invite. Try again."));
    }
  };

  if (invites.length === 0 && notifications.length === 0) return null;

  return (
    <div className="space-y-3 mb-6 w-full max-w-6xl mx-auto">
      <AnimatePresence>
        {invites.map((invite) => (
          <motion.div
            key={invite.id}
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="bg-brand-600/20 border border-brand-500/30 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 w-full shadow-xl shadow-brand-500/5 backdrop-blur-md"
          >
            <div>
              <h3 className="text-white font-bold text-sm">Band Invitation</h3>
              <p className="text-brand-200 text-sm mt-1">
                You have been invited to join <span className="font-bold text-white">{invite.band.name}</span> as a {bandRoleLabel(invite.role).toLowerCase()}.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => handleInviteResponse(invite.id, "decline")}
                className="px-4 py-2 rounded-xl text-sm font-medium bg-white/5 hover:bg-white/10 text-zinc-300 transition-colors"
              >
                Decline
              </button>
              <button
                onClick={() => handleInviteResponse(invite.id, "accept")}
                className="px-4 py-2 rounded-xl text-sm font-medium bg-brand-300 hover:bg-brand-200 text-[#241911] transition-colors"
              >
                Accept Invite
              </button>
            </div>
          </motion.div>
        ))}

        {notifications.length > 1 && (
          <div className="flex justify-end">
            <button
              onClick={handleMarkAllRead}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-400 hover:text-white px-3 py-1.5 rounded-lg glass hover:bg-white/10 transition-colors"
            >
              <CheckCheck className="w-3.5 h-3.5 text-cyan-400" />
              Mark All Read ({notifications.length})
            </button>
          </div>
        )}

        {notifications.map((notif) => (
          <motion.div
            key={notif.id}
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="group flex w-full min-w-0 items-start gap-2 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-3 shadow-lg transition-colors hover:border-cyan-500/40 hover:bg-zinc-900 focus-within:border-cyan-500/40"
          >
            <button type="button" onClick={() => void handleNotificationClick(notif)}
              className="flex min-h-11 min-w-0 flex-1 items-start gap-3 rounded-xl p-1 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300">
              <span className="mt-0.5 shrink-0 rounded-xl border border-cyan-500/20 bg-cyan-500/10 p-2 text-cyan-400">
                <Bell aria-hidden="true" className="size-4" />
              </span>
              <span className="min-w-0 break-words">
                <span className="block text-sm font-semibold text-white">
                  {displayNotificationTitle(notif.title)}
                  <ArrowRight aria-hidden="true" className="ml-2 inline size-3.5 text-zinc-500 transition-colors group-hover:text-cyan-400" />
                </span>
                <span className="mt-0.5 block text-xs text-zinc-400">{notif.message}</span>
              </span>
            </button>
            <button type="button" onClick={() => void markNotificationRead(notif.id)}
              aria-label={"Dismiss " + displayNotificationTitle(notif.title)}
              className="grid size-11 shrink-0 place-items-center rounded-lg text-zinc-400 transition-colors hover:bg-white/5 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300">
              <X aria-hidden="true" className="size-4" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
