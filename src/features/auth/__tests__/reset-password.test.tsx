import { afterEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ResetPasswordPage, { normaliseResetCode } from "../reset-password-page";
import { renderWithApp } from "@/test/render";
import { mockFetch } from "@/test/http";

afterEach(() => vi.unstubAllGlobals());

const PW = "a-long-new-password";
const routes = [{ path: "/reset-password", element: <ResetPasswordPage /> }];

function capture() {
  const bodies: Array<Record<string, unknown>> = [];
  mockFetch([{ method: "POST", path: "/api/v1/auth/password/reset", respond: (r) => (bodies.push(r.body as Record<string, unknown>), { body: {} }) }]);
  return bodies;
}

async function setPassword() {
  await userEvent.type(screen.getByLabelText(/^New password/), PW);
  await userEvent.type(screen.getByLabelText(/Confirm new password/), PW);
  await userEvent.click(screen.getByRole("button", { name: "Reset password" }));
}

describe("reset password", () => {
  it("opened from the email link: no code to copy, only the new password", async () => {
    const bodies = capture();
    const { router } = renderWithApp(routes, "/reset-password?token=dHomJl6UlMA-long_token");
    expect(screen.getByTestId("reset-from-link")).toHaveTextContent(/No code needed/);
    // The token leaves the address bar but the reset still works.
    await vi.waitFor(() => expect(router.state.location.search).not.toContain("token"));
    expect(screen.queryByLabelText(/Code from your email/)).toBeNull();
    await setPassword();
    expect(await screen.findByText(/Your password has been reset/)).toBeInTheDocument();
    expect(bodies[0]).toMatchObject({ token: "dHomJl6UlMA-long_token", newPassword: PW, emailOrMobile: null });
  });

  it("typed by hand: email + 6-digit OTP-style code, sent together", async () => {
    const bodies = capture();
    renderWithApp(routes, "/reset-password?email=buyer%40stockout.test");
    expect(screen.getByLabelText(/^Email/)).toHaveValue("buyer@stockout.test");
    const code = screen.getByLabelText(/Code from your email/);
    await userEvent.type(code, "01 23 4567");
    expect(code).toHaveValue("012345");
    expect(code).toHaveAttribute("inputmode", "numeric");
    await setPassword();
    expect(await screen.findByText(/Your password has been reset/)).toBeInTheDocument();
    // A string: the leading zero is kept.
    expect(bodies[0]).toMatchObject({ token: "012345", emailOrMobile: "buyer@stockout.test" });
  });

  it("asks for all 6 digits before sending", async () => {
    const bodies = capture();
    renderWithApp(routes, "/reset-password?email=buyer%40stockout.test");
    await userEvent.type(screen.getByLabelText(/Code from your email/), "123");
    await setPassword();
    expect(await screen.findByText("Enter all 6 digits.")).toBeInTheDocument();
    expect(bodies).toHaveLength(0);
  });

  it("still accepts a long code pasted from an older email", () => {
    expect(normaliseResetCode(" dHomJl6UlMA dEt1 ")).toBe("dHomJl6UlMAdEt1");
    expect(normaliseResetCode("1234567")).toBe("123456");
  });
});
