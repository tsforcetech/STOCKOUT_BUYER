/** "160 listings" with the number emphasised: bold, full-contrast number; the word stays muted. */
export function ListingCount({ n }: { n: number }) {
  return (
    <>
      <span className="font-semibold tabular-nums text-foreground">{n.toLocaleString("en-AE")}</span> {n === 1 ? "listing" : "listings"}
    </>
  );
}
