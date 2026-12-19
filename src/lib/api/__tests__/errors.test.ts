import { describe, expect, it } from "vitest";
import { apiErrorFromResponse, defaultMessageFor, EMAIL_SEND_FAILED, getErrorMessage, normaliseFieldName, parseErrorBody } from "../errors";

describe("parseErrorBody", () => {
  it("reads user-organization / catalog { error, message }", () => {
    expect(parseErrorBody({ error: "ROLE_NOT_FOUND", message: null })).toEqual({ code: "ROLE_NOT_FOUND", message: undefined, fieldErrors: undefined });
    expect(parseErrorBody({ error: "FORBIDDEN", message: "You do not have permission to view roles." }).message).toBe("You do not have permission to view roles.");
  });

  it("reads inventory-media { errorCode, message }", () => {
    expect(parseErrorBody({ errorCode: "FILE_SIZE_EXCEEDED", message: "Too big" })).toMatchObject({ code: "FILE_SIZE_EXCEEDED", message: "Too big" });
  });

  it("reads search-discovery ProblemDetails (numeric errorCode, symbolic errorSymbol)", () => {
    const parsed = parseErrorBody({ type: "https://tools.ietf.org/html/rfc7807", title: "MARKETPLACE_SAVED_SEARCH_LIMIT_EXCEEDED", status: 409, detail: "Limit reached.", errorCode: 50908, errorSymbol: "MARKETPLACE_SAVED_SEARCH_LIMIT_EXCEEDED", traceId: null });
    expect(parsed).toMatchObject({ code: "MARKETPLACE_SAVED_SEARCH_LIMIT_EXCEEDED", message: "Limit reached." });
  });

  it("reads identity ProblemDetails (detail preferred over title)", () => {
    const parsed = parseErrorBody({ type: "https://emcore.platform/errors/403", title: "Account Locked", status: 403, detail: "Account is temporarily locked." });
    expect(parsed.message).toBe("Account is temporarily locked.");
  });

  it("reads gateway problem+json with lowercase code", () => {
    expect(parseErrorBody({ title: "Forbidden", status: 403, detail: "x", code: "forbidden_access" }).code).toBe("forbidden_access");
  });

  it("maps ASP.NET ValidationProblemDetails PascalCase keys to camelCase fields", () => {
    const parsed = parseErrorBody({ title: "One or more validation errors occurred.", status: 400, errors: { Email: ["The Email field is required."], "$.roleCodes": ["bad"] } });
    expect(parsed.fieldErrors).toEqual({ email: ["The Email field is required."], roleCodes: ["bad"] });
  });

  it("returns empty for non-objects", () => {
    expect(parseErrorBody(undefined)).toEqual({});
    expect(parseErrorBody("<html>")).toEqual({ message: "<html>" });
  });
});

describe("apiErrorFromResponse", () => {
  it("classifies by status", () => {
    expect(apiErrorFromResponse(401, undefined, {}).kind).toBe("unauthorized");
    expect(apiErrorFromResponse(403, { error: "FORBIDDEN" }, {}).kind).toBe("forbidden");
    expect(apiErrorFromResponse(404, undefined, {}).kind).toBe("not_found");
    expect(apiErrorFromResponse(409, { error: "VERSION_CONFLICT" }, {}).kind).toBe("conflict");
    expect(apiErrorFromResponse(400, { errors: { Name: ["x"] } }, {}).kind).toBe("validation");
    expect(apiErrorFromResponse(503, undefined, {}).kind).toBe("unavailable");
  });

  it("never exposes raw server messages for 5xx", () => {
    const err = apiErrorFromResponse(500, { detail: "SqlException: Timeout at Server=db01" }, {});
    expect(err.message).not.toContain("SqlException");
    expect(err.kind).toBe("server");
  });

  it("captures Retry-After and request id", () => {
    const err = apiErrorFromResponse(429, { code: "rate_limit_exceeded" }, { retryAfter: "42", requestId: "req-1" });
    expect(err.retryAfterSeconds).toBe(42);
    expect(err.requestId).toBe("req-1");
    expect(getErrorMessage(err)).toContain("42 seconds");
  });
});

describe("normaliseFieldName", () => {
  it("handles prefixes and nested paths", () => {
    expect(normaliseFieldName("request.DisplayName")).toBe("displayName");
    expect(normaliseFieldName("Invitations[0].Email")).toBe("invitations[0].email");
  });
});

describe("customers never see technical server text", () => {
  const raw = "Branded auth template retrieval failed for 'AUTH_EMAIL_VERIFICATION_CODE' (TemplateResponseInvalid: TEMPLATE_CONTRACT_INVALID).";
  it("an email template failure becomes a plain 'couldn't send the email' message, for 4xx and 5xx", () => {
    expect(apiErrorFromResponse(400, { detail: raw }, {}).message).toBe(EMAIL_SEND_FAILED);
    expect(apiErrorFromResponse(500, { detail: raw }, {}).message).toBe(EMAIL_SEND_FAILED);
    expect(apiErrorFromResponse(422, { error: { code: "X", message: raw } }, {}).message).toBe(EMAIL_SEND_FAILED);
  });
  it("other internal text falls back to the default message; normal messages pass through", () => {
    expect(apiErrorFromResponse(400, { detail: "System.InvalidOperationException: Sequence contains no elements" }, {}).message).toBe(defaultMessageFor("http"));
    expect(apiErrorFromResponse(409, { detail: "An account with this email already exists." }, {}).message).toBe("An account with this email already exists.");
  });
});

describe("FE18-00 EMAIL_DELIVERY_UNAVAILABLE", () => {
  it("503 with the code gets the safe resend / sign-in message, never server text", async () => {
    const { apiErrorFromResponse, EMAIL_UNAVAILABLE } = await import("../errors");
    const e = apiErrorFromResponse(503, { title: "EMAIL_DELIVERY_UNAVAILABLE", errorCode: "EMAIL_DELIVERY_UNAVAILABLE", detail: "SMTP relay refused (Emcore.Notification...)" }, {});
    expect(e.code).toBe("EMAIL_DELIVERY_UNAVAILABLE");
    expect(e.message).toBe(EMAIL_UNAVAILABLE);
  });
});
