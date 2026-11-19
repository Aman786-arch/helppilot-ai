/** Only the dedicated launcher opts in. No public deployment can opt in. */
export const LOCAL_DEMO = Object.freeze({
  attempt: "7cfca38f-36a3-40ef-bbca-e250bb3d3586",
  database: "helppilot_guest_disposable_6a72e7faea19",
  origin: "http://127.0.0.1:3100",
});
export function localDemoEnabled(env: Record<string, string | undefined> = process.env) {
  return env.NODE_ENV === "development" && !env.VERCEL && !env.VERCEL_ENV && !env.CI
    && env.HELPPILOT_LOCAL_DEMO === LOCAL_DEMO.attempt
    && env.HELPPILOT_LOCAL_DEMO_DATABASE === LOCAL_DEMO.database
    && env.BETTER_AUTH_URL === LOCAL_DEMO.origin;
}
export function localDemoRequest(headers: Headers) {
  return headers.get("host") === "127.0.0.1:3100" && !headers.has("forwarded")
    && (!headers.has("x-forwarded-host") || headers.get("x-forwarded-host") === "127.0.0.1:3100")
    && (!headers.has("x-forwarded-proto") || headers.get("x-forwarded-proto") === "http")
    && (!headers.has("x-forwarded-for") || headers.get("x-forwarded-for") === "127.0.0.1");
}