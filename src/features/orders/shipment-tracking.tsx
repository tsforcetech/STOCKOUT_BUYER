import { ArrowSquareOutIcon, TruckIcon, WarningIcon } from "@phosphor-icons/react";
import { formatDateTime } from "@/lib/utils/format";
import type { BuyerShipmentBookingDto, SellerShipmentBookingDto } from "@/api/types/orders";

/**
 * Porter delivery for one seller's shipment (booking + tracking handoffs, 1 Dec). Reads only the server's stored
 * state; the frontend never calls Porter. Hidden while there's no booking or delivery isn't needed (self-pickup).
 */

const BUYER_STATUS: Record<string, string> = {
  ELIGIBILITY_PENDING: "Delivery is booked once the seller confirms and payment is taken.",
  READY_FOR_BOOKING: "Booking your delivery.",
  QUEUED: "Booking your delivery.",
  PROCESSING: "Booking your delivery.",
  IN_FLIGHT: "Booking your delivery.",
  RETRY_SCHEDULED: "Booking your delivery. This is taking a little longer than usual.",
  CONFIRMED: "Delivery booked.",
  OUTCOME_UNCERTAIN: "StockOut is checking your delivery booking.",
  FAILED: "StockOut is sorting out your delivery booking.",
  BLOCKED_CONFIGURATION: "StockOut is sorting out your delivery booking.",
  BLOCKED_MISSING_DATA: "StockOut is sorting out your delivery booking.",
  CANCELLATION_PENDING: "Delivery is being cancelled.",
  CANCELLED: "Delivery cancelled.",
};

/** Porter's trip states (open | accepted | live | ended | cancelled). */
const TRIP: Record<string, string> = {
  open: "Looking for a driver",
  accepted: "Driver on the way to pick up",
  live: "Picked up, on the way to you",
  ended: "Delivered",
  cancelled: "Trip cancelled",
};

const SELLER_TRIP: Record<string, string> = { ...TRIP, live: "Collected from you, on the way to the buyer" };

/** Only https links from the server; anything else is not shown as a link. */
const safeUrl = (u: string | null | undefined) => {
  if (!u) return null;
  try {
    const url = new URL(u);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
};

const needsAttention = (status: string) => ["FAILED", "BLOCKED_CONFIGURATION", "BLOCKED_MISSING_DATA", "OUTCOME_UNCERTAIN"].includes(status);

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  if (value == null || value === "") return null;
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right text-foreground">{value}</dd>
    </div>
  );
}

export function BuyerShipmentTracking({ booking }: { booking: BuyerShipmentBookingDto | null | undefined }) {
  if (!booking || booking.bookingStatus === "NOT_REQUIRED") return null;
  const confirmed = booking.bookingStatus === "CONFIRMED";
  const link = confirmed ? safeUrl(booking.trackingUrl) : null;
  const trip = confirmed && booking.providerStatus ? TRIP[booking.providerStatus.toLowerCase()] : null;
  return (
    <section aria-label="Delivery tracking" className="border-t border-border px-4 py-3 text-sm">
      <p className="flex items-center gap-2 font-medium text-foreground">
        <TruckIcon className="size-4 shrink-0" aria-hidden /> {trip ?? BUYER_STATUS[booking.bookingStatus] ?? "Delivery being arranged."}
      </p>
      {needsAttention(booking.bookingStatus) && (
        <p className="mt-1 flex gap-1.5 text-xs text-muted-foreground">
          <WarningIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden /> No action needed from you; we&apos;ll update this page.
        </p>
      )}
      <dl className="mt-2 space-y-1">
        <Row label="Vehicle" value={booking.selectedVehicleType} />
        <Row label="Driver" value={booking.driverAssigned && ["accepted", "live"].includes((booking.providerStatus ?? "").toLowerCase()) ? booking.driverName : null} />
        <Row label="Pickup expected" value={!booking.physicalCollectionAtUtc && booking.estimatedPickupTimeUtc ? formatDateTime(booking.estimatedPickupTimeUtc) : null} />
        <Row label="Picked up" value={booking.physicalCollectionAtUtc ? formatDateTime(booking.physicalCollectionAtUtc) : null} />
        <Row label="Delivered" value={booking.deliveryCompletedAtUtc ? formatDateTime(booking.deliveryCompletedAtUtc) : null} />
      </dl>
      {booking.nextActionHint && <p className="mt-2 text-xs text-muted-foreground">{booking.nextActionHint}</p>}
      {link && (
        <a href={link} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4">
          Track delivery <ArrowSquareOutIcon className="size-4" aria-hidden />
        </a>
      )}
      {booking.trackingFreshnessAtUtc && <p className="mt-1 text-[11px] text-muted-foreground">Updated {formatDateTime(booking.trackingFreshnessAtUtc)}</p>}
    </section>
  );
}

const SELLER_STATUS: Record<string, string> = {
  ...BUYER_STATUS,
  ELIGIBILITY_PENDING: "Pickup is booked after you confirm and the buyer's payment is taken.",
  CONFIRMED: "Pickup booked with the carrier.",
  OUTCOME_UNCERTAIN: "StockOut is checking the pickup booking.",
  FAILED: "StockOut is sorting out the pickup booking.",
  BLOCKED_CONFIGURATION: "StockOut is sorting out the pickup booking.",
  BLOCKED_MISSING_DATA: "The pickup couldn't be booked: your collection address or contact details are incomplete. StockOut will contact you.",
};

export function SellerShipmentTracking({ booking }: { booking: SellerShipmentBookingDto | null | undefined }) {
  if (!booking || booking.bookingStatus === "NOT_REQUIRED") return null;
  const confirmed = booking.bookingStatus === "CONFIRMED";
  const trip = confirmed && booking.providerStatus ? SELLER_TRIP[booking.providerStatus.toLowerCase()] : null;
  return (
    <section aria-label="Carrier pickup" className="rounded-2xl border border-border bg-surface p-4 text-sm">
      <h2 className="flex items-center gap-2 font-heading text-base font-bold text-foreground">
        <TruckIcon className="size-5" aria-hidden /> Carrier pickup
      </h2>
      <p className="mt-1 text-body">{trip ?? SELLER_STATUS[booking.bookingStatus] ?? "Pickup being arranged."}</p>
      <dl className="mt-3 space-y-1">
        <Row label={`${booking.providerName ?? "Carrier"} reference`} value={booking.carrierReferenceNumber ? <span className="font-mono">{booking.carrierReferenceNumber}</span> : null} />
        <Row label="Vehicle" value={booking.selectedVehicleType} />
        <Row label="Driver" value={booking.driverAssigned ? [booking.driverName, booking.driverVehicleNumber].filter(Boolean).join(" · ") || null : null} />
        <Row label="Pickup expected" value={!booking.physicalCollectionAtUtc && booking.estimatedPickupTimeUtc ? formatDateTime(booking.estimatedPickupTimeUtc) : null} />
        <Row label="Collected" value={booking.physicalCollectionAtUtc ? formatDateTime(booking.physicalCollectionAtUtc) : null} />
        <Row label="Delivered" value={booking.deliveryCompletedAtUtc ? formatDateTime(booking.deliveryCompletedAtUtc) : null} />
        <Row label="Pickup from" value={confirmed ? booking.collectionAddressSummary : null} />
        <Row label="Carrier cancellation" value={booking.carrierCancellationStatus} />
      </dl>
      {confirmed && booking.collectionInstructions && <p className="mt-2 rounded-lg bg-cream p-2 text-xs text-body">{booking.collectionInstructions}</p>}
    </section>
  );
}
