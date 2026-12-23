import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { SupportHelp, SupportWhatsAppButton } from "../support-contact";
import { supportWhatsAppUrl } from "@/lib/support";

describe("StockOut Support contact", () => {
  it("links call, WhatsApp (with the order number prefilled) and email", () => {
    render(<SupportHelp topic="Help with StockOut order SO-10000021" />);
    expect(screen.getByRole("link", { name: /\+971 50 285 7003/ })).toHaveAttribute("href", "tel:+971502857003");
    expect(screen.getByRole("link", { name: /WhatsApp/ })).toHaveAttribute("href", "https://wa.me/971502857003?text=Help%20with%20StockOut%20order%20SO-10000021");
    expect(screen.getByRole("link", { name: /info@stockoutme.com/ }).getAttribute("href")).toMatch(/^mailto:info@stockoutme\.com\?subject=/);
  });

  it("floating WhatsApp button stays off checkout", () => {
    const { rerender } = render(<SupportWhatsAppButton pathname="/search" />);
    expect(screen.getByTestId("support-whatsapp-fab")).toHaveAttribute("href", supportWhatsAppUrl("Hello StockOut Support, I need help with "));
    rerender(<SupportWhatsAppButton pathname="/checkout" />);
    expect(screen.queryByTestId("support-whatsapp-fab")).not.toBeInTheDocument();
  });
});
