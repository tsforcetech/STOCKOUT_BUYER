import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth/auth-context";
import { notificationsService } from "@/services/notifications.service";
import type { UserNotificationDto } from "@/api/types/notifications";
import { notificationHref } from "@/features/notifications/notification-target";
import { orderRef, SeenStore, type AlertKind, type LiveAlert } from "./live-alert";
import { useLiveAlerts } from "./live-alert-center";

/** Notification type → what kind of alert it is and what the button says. Unknown types fall back by keyword. */
const TYPES: Record<string, { kind: AlertKind; action?: string }> = {
  SELLER_NEW_ORDER_RECEIVED: { kind: "order", action: "Review & confirm order" },
  SELLER_ORDER_CONFIRMATION_REMINDER: { kind: "attention", action: "Confirm order now" },
  SELLER_ORDER_CANCELLED: { kind: "attention", action: "View order" },
  SELLER_ORDER_CLAIM_SUBMITTED: { kind: "attention", action: "Review claim" },
  SELLER_ORDER_ACCEPTED: { kind: "update", action: "View order" },
  SELLER_ORDER_DELIVERED: { kind: "update", action: "View order" },
  SELLER_ORDER_REJECTED: { kind: "attention", action: "View order" },
  SELLER_COLLECTION_SCHEDULED: { kind: "update", action: "View collection" },
  BUYER_DELIVERY_ADDRESS_CHANGED: { kind: "attention", action: "See new address" },
  SELLER_PAYOUT_SENT: { kind: "payment", action: "View payouts" },
  SELLER_PAYOUT_SETUP_INCOMPLETE: { kind: "attention", action: "Finish payout setup" },
  SELLER_LISTING_CHANGES_REQUESTED: { kind: "attention", action: "Fix listing" },
  SELLER_LISTING_ADMIN_UPDATED: { kind: "info", action: "View listing" },
  SELLER_LISTING_PUBLISHED: { kind: "info", action: "View listing" },
  SELLER_VERIFICATION_APPROVED: { kind: "seller", action: "View business" },
  SELLER_VERIFICATION_REJECTED: { kind: "attention", action: "View business" },
  SELLER_VERIFICATION_DOCUMENTS_NEEDED: { kind: "attention", action: "Upload documents" },
  SELLER_IMPORT_COMPLETED: { kind: "info", action: "View import" },
};

export function kindOf(type: string): { kind: AlertKind; action: string } {
  const t = type.toUpperCase();
  const known = TYPES[t];
  if (known) return { kind: known.kind, action: known.action ?? "Open" };
  if (/NEW_ORDER|ORDER_PLACED|ORDER_RECEIVED/.test(t)) return { kind: "order", action: "View order" };
  if (/CANCEL|CLAIM|REJECT|DISPUTE|REMINDER|OVERDUE|ESCALAT/.test(t)) return { kind: "attention", action: "Open" };
  if (/PAYMENT|PAYOUT|REFUND|CHARGE/.test(t)) return { kind: "payment", action: "Open" };
  if (/ORDER|DELIVER|DISPATCH|COLLECT|PICKUP/.test(t)) return { kind: "update", action: "View order" };
  return { kind: "info", action: "Open" };
}

export function alertFromNotification(n: UserNotificationDto): LiveAlert {
  const { kind, action } = kindOf(n.notificationType);
  const href = notificationHref(n);
  const ref = orderRef(n.title) ?? orderRef(n.message);
  const facts = [
    ...(ref ? [{ label: "Order", value: ref }] : []),
    { label: "Received", value: new Date(n.createdAtUtc).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) },
  ];
  return { key: `n:${n.notificationId}`, kind, title: n.title, message: n.message, facts, action: href ? { label: action, to: href } : undefined, at: n.createdAtUtc, notificationId: n.notificationId };
}

/**
 * Watches the signed-in user's unread inbox (every 20 s, also in a background tab so the chime still plays) and pops
 * anything not shown before. The first visit on a browser only records what is already there (no flood of old
 * items); later visits pop what arrived while you were away.
 */
export function useInboxAlerts({ filter }: { filter?: (n: UserNotificationDto) => boolean } = {}) {
  const { status, user } = useAuth();
  const { push } = useLiveAlerts();
  const store = React.useMemo(() => (user?.userId ? new SeenStore(`stockout.alerts.seen.${user.userId}`) : null), [user?.userId]);
  const q = useQuery({
    queryKey: ["notifications", "live-alerts"],
    queryFn: ({ signal }) => notificationsService.list({ unreadOnly: true, page: 1, pageSize: 20 }, signal),
    enabled: status === "authenticated" && !!store,
    refetchInterval: 20_000,
    refetchIntervalInBackground: true,
    staleTime: 10_000,
    retry: 1,
  });
  React.useEffect(() => {
    if (!q.data || !store) return;
    // A malformed or partial response never breaks the portal: no list, no alerts.
    const list = Array.isArray(q.data.items) ? q.data.items : [];
    const items = list.filter((n) => n && n.notificationId && !n.isRead && (!filter || filter(n)));
    const seen = store.read();
    if (!seen) {
      store.write(items.map((n) => n.notificationId));
      return;
    }
    const fresh = items.filter((n) => !seen.has(n.notificationId));
    if (!fresh.length) return;
    fresh.forEach((n) => seen.add(n.notificationId));
    store.write(seen);
    push(fresh.map(alertFromNotification));
  }, [q.data, store, filter, push]);
}
