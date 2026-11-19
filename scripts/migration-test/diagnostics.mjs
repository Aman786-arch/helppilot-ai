import { SafetyError } from "./guard.mjs";

// Controlled labels only: never log raw errors, messages, stacks, or query results.
const codes = {
  ENOTFOUND: ["DNS resolution", "DNS_FAILURE", "Check local DNS and the independently pinned endpoint."],
  EAI_AGAIN: ["DNS resolution", "DNS_FAILURE", "Resolve local DNS availability before retrying."],
  ECONNREFUSED: ["network connection", "CONNECTION_REFUSED", "Check endpoint availability and outbound PostgreSQL port access."],
  ETIMEDOUT: ["network connection", "NETWORK_TIMEOUT", "Check firewall access to the verified test endpoint."],
  ECONNRESET: [null, "CONNECTION_RESET", "Check network stability and endpoint availability; retain TLS verification."],
  ERR_TLS_CERT_ALTNAME_INVALID: ["hostname verification", "HOSTNAME_MISMATCH", "Verify the independent hostname pin and certificate identity; retain hostname verification."],
  CERT_HAS_EXPIRED: ["certificate authorization", "CERTIFICATE_EXPIRED", "Check the system clock and trusted certificate chain."],
  UNABLE_TO_VERIFY_LEAF_SIGNATURE: ["certificate authorization", "UNTRUSTED_CERTIFICATE", "Check the trusted CA chain and any TLS inspection proxy; retain certificate validation."],
  UNABLE_TO_GET_ISSUER_CERT_LOCALLY: ["certificate authorization", "UNTRUSTED_CERTIFICATE", "Check Node's trusted CA configuration and any TLS inspection proxy."],
  SELF_SIGNED_CERT_IN_CHAIN: ["certificate authorization", "UNTRUSTED_CERTIFICATE", "Check the trusted CA chain and any TLS inspection proxy."],
  DEPTH_ZERO_SELF_SIGNED_CERT: ["certificate authorization", "UNTRUSTED_CERTIFICATE", "Have an administrator verify the certificate chain independently."],
  ERR_SSL_WRONG_VERSION_NUMBER: ["TLS handshake", "TLS_HANDSHAKE_FAILURE", "Check endpoint protocol and network interception; do not weaken TLS."],
  "28P01": ["PostgreSQL authentication", "AUTHENTICATION_REJECTED", "Verify the saved test login/password locally against the test branch. No credential changes were made."],
  "28000": ["PostgreSQL authentication", "AUTHORIZATION_REJECTED", "Check login eligibility and endpoint access policy for the test role."],
  "3D000": ["database selection", "DATABASE_NOT_FOUND", "Verify the required test database exists on the verified branch."],
  "42501": [null, "INSUFFICIENT_PRIVILEGE", "Have an administrator review the dedicated test role's minimum privileges; do not bypass checks with an elevated role."],
  "42703": [null, "UNDEFINED_COLUMN", "Review the read-only catalog query against the PostgreSQL version."],
  "42601": [null, "SQL_SYNTAX_ERROR", "Review the read-only query syntax; do not modify the migration to bypass this failure."],
  "57014": [null, "QUERY_CANCELLED", "Check endpoint responsiveness and read-only query timeout."],
};

export function describeFailure(error, stage) {
  const code = Object.hasOwn(codes, error?.code) ? error.code : undefined;
  const match = code && codes[code];
  const sqlstate = typeof error?.code === "string" && /^[0-9A-Z]{5}$/.test(error.code) && ["ERROR", "FATAL", "PANIC"].includes(error.severity);
  return {
    stage: match?.[0] ?? stage,
    category: match?.[1] ?? (error instanceof SafetyError ? "SAFETY_GUARD_REJECTED" : sqlstate ? "POSTGRESQL_ERROR" : "UNCLASSIFIED_FAILURE"),
    code: code ?? (sqlstate ? error.code : "UNAVAILABLE"),
    correction: match?.[2] ?? "Review the named stage and its safety requirements. Raw details are suppressed; do not bypass guards.",
  };
}

export function formatFailure(error, stage) {
  const d = describeFailure(error, stage);
  return `FAILED stage: ${d.stage}\nCategory: ${d.category}\nSQLSTATE / Node code: ${d.code}\nSuggested correction: ${d.correction}`;
}

// Observe existing socket/pg events without changing connection or TLS settings.
export function trackConnectionStages(client, onStage) {
  onStage("DNS / network connection");
  client.connection.stream.once("lookup", error => { if (!error) onStage("network connection"); });
  client.connection.once("connect", () => onStage("TLS handshake / certificate verification"));
  client.connection.once("sslconnect", () => {
    client.connection.stream.once("secureConnect", () => onStage("PostgreSQL startup / authentication / database selection"));
  });
}
