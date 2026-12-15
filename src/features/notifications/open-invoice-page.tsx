import * as React from "react";
import { Link, useNavigate, useParams } from "react-router";
import { CircleNotchIcon } from "@phosphor-icons/react";
import { useSellerMode } from "@/lib/seller/seller-context";
import { invoicesService } from "@/services/invoices.service";
import { EmptyState } from "@/components/feedback/states";

/**
 * /go/invoice/:invoiceId — an INVOICE notification carries only the invoice id; invoices are shown on their order.
 * Ask the buyer side first (tax invoice to the buyer), then each of the user's seller organisations (the active one
 * first), and open the order / seller sub-order that owns it.
 */
export default function OpenInvoicePage() {
  const { invoiceId = "" } = useParams();
  const navigate = useNavigate();
  const { sellers, activeSeller } = useSellerMode();
  const [failed, setFailed] = React.useState(false);
  const sellerIds = React.useMemo(
    () => [activeSeller?.sellerId, ...sellers.map((s) => s.sellerId)].filter((v, i, a): v is string => !!v && a.indexOf(v) === i),
    [sellers, activeSeller?.sellerId],
  );

  React.useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const inv = await invoicesService.buyerInvoice(invoiceId);
        if (live && inv?.orderId) return void navigate(`/account/orders/${inv.orderId}`, { replace: true });
      } catch {
        /* not a buyer invoice of this user: try seller side */
      }
      for (const sellerId of sellerIds) {
        try {
          const inv = await invoicesService.sellerInvoice(sellerId, invoiceId);
          if (!live) return;
          if (inv?.subOrderId) return void navigate(`/seller/orders/${inv.subOrderId}`, { replace: true });
          if (inv?.orderId) return void navigate("/seller/orders", { replace: true });
        } catch {
          /* next organisation */
        }
      }
      if (live) setFailed(true);
    })();
    return () => {
      live = false;
    };
  }, [invoiceId, sellerIds, navigate]);

  if (failed)
    return (
      <div className="mx-auto max-w-lg py-16">
        <EmptyState
          title="This invoice couldn't be opened"
          description="It may belong to another account or organisation. Your invoices are also on each order's page."
          action={
            <Link to="/account/orders" className="font-semibold underline underline-offset-4">
              Go to my orders
            </Link>
          }
        />
      </div>
    );
  return (
    <div className="flex items-center justify-center gap-2 py-24 text-sm text-muted-foreground" role="status">
      <CircleNotchIcon className="size-5 animate-spin" /> Opening the invoice's order…
    </div>
  );
}
