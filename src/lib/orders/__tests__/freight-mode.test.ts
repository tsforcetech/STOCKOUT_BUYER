import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("pre-checkout delivery figure (delivery pricing handoff 30 Nov)", () => {
  it("shows the fixed AED price when the deploy sets one", async () => {
    vi.stubEnv("VITE_FREIGHT_FIXED_AED", "10");
    vi.resetModules();
    expect((await import("../freight")).FREIGHT_FEE_AED).toBe(10);
  });

  it("has no flat price when delivery is quoted per order", async () => {
    vi.stubEnv("VITE_FREIGHT_FIXED_AED", "");
    vi.resetModules();
    expect((await import("../freight")).FREIGHT_FEE_AED).toBeNull();
  });
});
