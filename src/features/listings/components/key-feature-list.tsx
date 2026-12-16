import { CheckIcon } from "@phosphor-icons/react";
import { cn } from "@/lib/utils/cn";

/** A listing's key features (BE-1), in the seller's order, as short ticked points. Nothing when there are none. */
export function KeyFeatureList({ features, compact, className }: { features?: string[] | null; compact?: boolean; className?: string }) {
  const list = (features ?? []).map((f) => f.trim()).filter(Boolean);
  if (!list.length) return null;
  return (
    <ul className={cn(compact ? "space-y-0.5" : "space-y-1.5", className)} aria-label="Key features" data-testid="key-features">
      {list.map((f) => (
        <li key={f} className={cn("flex items-start gap-1.5", compact ? "text-xs text-body" : "text-sm text-foreground")}>
          <CheckIcon weight="bold" className={cn("shrink-0 text-success", compact ? "mt-0.5 size-3" : "mt-0.5 size-4")} aria-hidden />
          <span className={cn("min-w-0", compact ? "truncate" : "break-words")}>{f}</span>
        </li>
      ))}
    </ul>
  );
}
