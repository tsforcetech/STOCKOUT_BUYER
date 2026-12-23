import * as React from "react";
import { AuthSupport } from "@/components/common/support-contact";
import { Link, useSearchParams } from "react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { CheckCircleIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormError, FormField } from "@/components/forms/form-field";
import { authService } from "@/services/auth.service";
import { getErrorMessage, isApiError } from "@/lib/api/errors";
import { cn } from "@/lib/utils/cn";
import { AuthCard, AuthShell } from "./auth-shell";

/** identity-access: minimum length 12, no complexity rules (Identity:MinimumPasswordLength). */
export const PASSWORD_MIN_LENGTH = 12;

/**
 * The reset code a customer types. The target is a 6-digit code (OTP style); older emails carry a long code, which can
 * still be pasted. Digits only → max 6; anything else (a pasted long code) is kept as is, without spaces.
 */
export function normaliseResetCode(raw: string) {
  const v = raw.replace(/\s+/g, "");
  return /^\d*$/.test(v) ? v.slice(0, 6) : v.slice(0, 200);
}

function ResetCodeInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const otp = /^\d{0,6}$/.test(value);
  return (
    <Input
      id="token"
      inputMode={otp ? "numeric" : "text"}
      autoComplete="one-time-code"
      autoCapitalize="off"
      spellCheck={false}
      placeholder="6-digit code"
      value={value}
      onChange={(e) => onChange(normaliseResetCode(e.target.value))}
      className={cn(otp ? "h-12 text-center font-heading text-2xl tracking-[0.5em] placeholder:text-base placeholder:tracking-normal" : "font-mono text-sm")}
    />
  );
}

export default function ResetPasswordPage() {
  const [params, setParams] = useSearchParams();
  // Opened from the email's "Reset password" button: the token is in the link, so the customer never types it.
  // Read once, then taken out of the address bar (history, screenshots, shared screens). Kept only in memory.
  const [linkToken] = React.useState(() => params.get("token")?.trim() || "");
  React.useEffect(() => {
    if (!params.has("token")) return;
    const next = new URLSearchParams(params);
    next.delete("token");
    setParams(next, { replace: true });
  }, [params, setParams]);
  const fromLink = linkToken.length > 0;
  const [done, setDone] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const schema = React.useMemo(
    () =>
      z
        .object({
          email: fromLink ? z.string() : z.string().trim().min(1, "Enter the email you used to sign up."),
          token: z.string().trim().min(1, "Enter the code from your email."),
          newPassword: z.string().min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters.`),
          confirm: z.string(),
        })
        .refine((v) => fromLink || !/^\d+$/.test(v.token) || v.token.length === 6, { path: ["token"], message: "Enter all 6 digits." })
        .refine((v) => v.newPassword === v.confirm, { path: ["confirm"], message: "Passwords don't match." }),
    [fromLink],
  );
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { email: params.get("email") ?? "", token: linkToken, newPassword: "", confirm: "" },
  });
  const token = form.watch("token");

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      // Link: { token, newPassword }. Code: six digits as a string (leading zeros kept) + the email it was sent to.
      const email = fromLink ? null : values.email.trim() || params.get("email") || null;
      await authService.resetPassword(values.token.trim(), values.newPassword, email);
      form.reset({ email: "", token: "", newPassword: "", confirm: "" });
      setDone(true);
    } catch (err) {
      setError(
        isApiError(err) && err.status === 400
          ? fromLink
            ? "This reset link has expired or was already used. Request a new one below."
            : "The code is incorrect or has expired. Check it, or request a new one."
          : getErrorMessage(err),
      );
    }
  });

  return (
    <AuthShell>
      <AuthCard title="Choose a new password" subtitle={done ? "Password updated" : undefined}>
        {done ? (
          <div className="mx-auto max-w-[440px] space-y-6">
            <p className="text-sm text-body">Your password has been reset and all existing sessions were signed out.</p>
            <Button asChild size="lg" className="w-full">
              <Link to="/login">Sign in</Link>
            </Button>
          </div>
        ) : (
          <form onSubmit={onSubmit} noValidate className="mx-auto w-full max-w-[440px] space-y-6">
            <FormError message={error} />
            {fromLink ? (
              <p role="status" data-testid="reset-from-link" className="flex items-start gap-2 rounded-md bg-success-soft px-3 py-2 text-sm text-success-soft-foreground">
                <CheckCircleIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
                Opened from your email. No code needed: just choose your new password.
              </p>
            ) : (
              <>
                <FormField label="Email" htmlFor="email" required error={form.formState.errors.email?.message}>
                  <Input id="email" type="email" autoComplete="username" {...form.register("email")} />
                </FormField>
                <FormField
                  label="Code from your email"
                  htmlFor="token"
                  required
                  hint="Easier: tap “Reset password” in the email and you won't need the code."
                  error={form.formState.errors.token?.message}
                >
                  <ResetCodeInput value={token} onChange={(v) => form.setValue("token", v, { shouldValidate: form.formState.isSubmitted })} />
                </FormField>
              </>
            )}
            <FormField label="New password" htmlFor="newPassword" required hint={`At least ${PASSWORD_MIN_LENGTH} characters.`} error={form.formState.errors.newPassword?.message}>
              <Input id="newPassword" type="password" autoComplete="new-password" autoFocus={fromLink} {...form.register("newPassword")} />
            </FormField>
            <FormField label="Confirm new password" htmlFor="confirm" required error={form.formState.errors.confirm?.message}>
              <Input id="confirm" type="password" autoComplete="new-password" {...form.register("confirm")} />
            </FormField>
            <Button type="submit" size="lg" className="w-full" loading={form.formState.isSubmitting}>
              Reset password
            </Button>
            <p className="flex justify-between text-sm">
              <Link to="/forgot-password" className="text-muted-foreground hover:text-foreground">
                Send a new code
              </Link>
              <Link to="/login" className="text-muted-foreground hover:text-foreground">
                Back to log in
              </Link>
            </p>
            <AuthSupport topic="Help resetting my StockOut password" />
          </form>
        )}
      </AuthCard>
    </AuthShell>
  );
}
