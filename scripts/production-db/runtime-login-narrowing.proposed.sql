-- REVIEW ONLY. Not executed. Only helppilot_prod_app_runtime may be altered here.
-- Preconditions: pinned verified-TLS owner session; one successful scoped read_only
-- creation and private credential capture; expected attributes/memberships/ACLs.
-- Run the freeze as its own committed statement BEFORE the narrowing transaction.
ALTER ROLE "helppilot_prod_app_runtime" NOLOGIN;

BEGIN;
ALTER ROLE "helppilot_prod_app_runtime" NOINHERIT;
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM "helppilot_prod_app_runtime";
ALTER DEFAULT PRIVILEGES FOR ROLE "helppilot_prod_owner" IN SCHEMA public
  REVOKE SELECT ON TABLES FROM "helppilot_prod_app_runtime";
REVOKE CREATE, TEMPORARY ON DATABASE "helppilot_prod" FROM "helppilot_prod_app_runtime";
REVOKE CREATE ON SCHEMA public FROM "helppilot_prod_app_runtime";
GRANT CONNECT ON DATABASE "helppilot_prod" TO "helppilot_prod_app_runtime";
GRANT USAGE ON SCHEMA public TO "helppilot_prod_app_runtime";
GRANT SELECT ON TABLE public."User", public."Account", public."Session",
  public."Workspace", public."WorkspaceMember" TO "helppilot_prod_app_runtime";
GRANT INSERT ("id","name","email","emailVerified","image","createdAt","updatedAt")
  ON public."User" TO "helppilot_prod_app_runtime";
GRANT UPDATE ("emailVerified","updatedAt") ON public."User" TO "helppilot_prod_app_runtime";
GRANT INSERT ("id","accountId","providerId","userId","password","createdAt","updatedAt")
  ON public."Account" TO "helppilot_prod_app_runtime";
GRANT INSERT ("id","expiresAt","token","createdAt","updatedAt","ipAddress","userAgent","userId")
  ON public."Session" TO "helppilot_prod_app_runtime";
GRANT UPDATE ("expiresAt","updatedAt") ON public."Session" TO "helppilot_prod_app_runtime";
GRANT DELETE ON public."Session" TO "helppilot_prod_app_runtime";
GRANT INSERT ("id","name","slug","createdAt","updatedAt")
  ON public."Workspace" TO "helppilot_prod_app_runtime";
GRANT INSERT ("id","workspaceId","userId","role","createdAt","updatedAt","deactivatedAt")
  ON public."WorkspaceMember" TO "helppilot_prod_app_runtime";
-- The approved caller must verify exact ACLs and all postconditions here BEFORE
-- COMMIT. Do not run this file directly: failure must ROLLBACK, leaving NOLOGIN.
-- COMMIT intentionally omitted. LOGIN activation is also intentionally omitted.
