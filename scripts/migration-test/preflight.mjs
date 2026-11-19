import { ensure, verifyNeonIdentity, verifyTls, verifyDatabaseIdentity, verifyFreshState } from "./guard.mjs";

const API_ORIGIN = "https://console.neon.tech/api/v2";

/** Only GET metadata; never connection_uri/password endpoints or a mutation API. */
export async function fetchNeonIdentity(config) {
  const project = encodeURIComponent(config.projectId);
  const branch = encodeURIComponent(config.branchId);
  const original = encodeURIComponent(config.originalBranchId);
  const base = `/projects/${project}`;
  async function get(path) {
    let response;
    try {
      response = await fetch(API_ORIGIN + path, {
        method: "GET", headers: { Authorization: `Bearer ${config.apiKey}`, Accept: "application/json" },
        redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10000),
      });
    } catch { ensure(false, "Independent Neon control-plane verification failed. Database access and write authorization are blocked."); }
    ensure(response.ok, "Neon metadata is unavailable or the API key lacks access. Database access and write authorization are blocked.");
    try { return await response.json(); } catch { ensure(false, "Neon returned unreadable identity metadata."); }
  }
  const [p, b, o, e, originalEndpoints, database, role] = await Promise.all([
    get(base), get(`${base}/branches/${branch}`), get(`${base}/branches/${original}`),
    get(`${base}/endpoints/${encodeURIComponent(config.endpointId)}`),
    get(`${base}/branches/${original}/endpoints`),
    get(`${base}/branches/${branch}/databases/helppilot_dev`),
    get(`${base}/branches/${branch}/roles/${encodeURIComponent(config.role)}`),
  ]);
  const metadata = { project: p.project, branch: b.branch, original: o.branch, endpoint: e.endpoint, originalEndpoints: originalEndpoints.endpoints, database: database.database, role: role.role };
  verifyNeonIdentity(config, metadata);
  return metadata;
}

/** This function never commits a write. It must run before every future integration transaction. */
export async function readOnlyPreflight(client, config, onStage = () => {}) {
  onStage("TLS authorization / hostname verification");
  verifyTls(client.connection.stream, config);
  onStage("begin read-only transaction");
  await client.query("BEGIN READ ONLY");
  let failed = false;
  try {
    onStage("read-only database identity / permission metadata query");
    const identity = (await client.query(`
      SELECT current_database() AS database, current_user AS login, session_user AS session_login,
        current_schema() AS schema, current_setting('server_version_num') AS version,
        current_setting('transaction_read_only') AS read_only,
        current_setting('default_transaction_read_only') AS default_read_only,
        pg_is_in_recovery() AS in_recovery,
        has_database_privilege(current_user, current_database(), 'CREATE') AS database_create,
        has_schema_privilege(current_user, 'public', 'USAGE') AS schema_usage,
        has_schema_privilege(current_user, 'public', 'CREATE') AS schema_create,
        (SELECT rolcanlogin FROM pg_catalog.pg_roles WHERE rolname = current_user) AS can_login
    `)).rows[0];
    onStage("read-only inherited-role metadata query");
    const dangerousRoles = (await client.query(`
      WITH RECURSIVE held(oid) AS (
        SELECT oid FROM pg_catalog.pg_roles WHERE rolname = current_user
        UNION SELECT membership.roleid FROM pg_catalog.pg_auth_members membership JOIN held ON membership.member = held.oid
      )
      SELECT r.rolname FROM held JOIN pg_catalog.pg_roles r ON r.oid = held.oid
      WHERE r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls
    `)).rows;
    verifyDatabaseIdentity(config, identity, dangerousRoles, onStage);
    onStage("empty schema catalog checks");
    const relations = (await client.query(`
      SELECT object.relname, object.relkind, pg_get_userbyid(object.relowner) AS owner,
        object.relrowsecurity AS rls, object.relforcerowsecurity AS force_rls
      FROM pg_catalog.pg_class object JOIN pg_catalog.pg_namespace namespace ON namespace.oid = object.relnamespace
      WHERE namespace.nspname = 'public' AND object.relkind IN ('r','p','v','m','S','f','c')
    `)).rows;
    const enums = (await client.query(`SELECT type.typname FROM pg_catalog.pg_type type JOIN pg_catalog.pg_namespace namespace ON namespace.oid = type.typnamespace WHERE namespace.nspname = 'public' AND type.typtype IN ('e','d','r','m')`)).rows;
    const routines = (await client.query(`SELECT routine.proname FROM pg_catalog.pg_proc routine JOIN pg_catalog.pg_namespace namespace ON namespace.oid = routine.pronamespace WHERE namespace.nspname = 'public'`)).rows;
    const state = { relations, enums, routines, historyRows: 0 };
    // Reject views, RLS, and foreign ownership before querying any purported migration ledger.
    verifyFreshState(state, config);
    if (relations.some(row => row.relname === "_prisma_migrations")) {
      onStage("empty migration history check");
      state.historyRows = Number((await client.query('SELECT count(*) AS count FROM "public"."_prisma_migrations"')).rows[0].count);
    }
    verifyFreshState(state, config);
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    // A cleanup failure must not hide the original error or its stage.
    if (failed) await client.query("ROLLBACK").catch(() => {});
    else {
      onStage("read-only rollback");
      await client.query("ROLLBACK");
    }
  }
}
