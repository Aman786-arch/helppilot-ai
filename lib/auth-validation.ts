export type FormState = { success?: string; error?: string; fields?: Record<string, string> };
export type AuthInput = { name?: string; email: string; password: string };

export function validateAuthInput(input: Record<string, unknown>, registration: boolean) {
  const fields: Record<string, string> = {};
  const allowed = registration ? ["name", "email", "password", "confirmPassword"] : ["email", "password"];
  if (Object.keys(input).some(key => !allowed.includes(key))) fields.form = "Unexpected form fields.";
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const password = typeof input.password === "string" ? input.password : "";
  if (registration && (name.length < 2 || name.length > 160 || /[\x00-\x1f]/.test(name))) fields.name = "Enter a name between 2 and 160 characters.";
  if (email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fields.email = "Enter a valid email address.";
  if (password.length < (registration ? 12 : 1) || password.length > 128) fields.password = registration ? "Use 12–128 characters." : "Enter your password (up to 128 characters).";
  if (registration && input.confirmPassword !== password) fields.confirmPassword = "Passwords must match.";
  return { fields, valid: Object.keys(fields).length === 0, data: { ...(registration ? { name } : {}), email, password } as AuthInput };
}

export function validateWorkspaceInput(input: Record<string, unknown>) {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const slug = typeof input.slug === "string" ? input.slug : "";
  const fields: Record<string, string> = {};
  if (Object.keys(input).some(key => !["name", "slug"].includes(key))) fields.form = "Workspace identity and owner are assigned by the server.";
  if (!name || name.length > 160 || /[\x00-\x1f]/.test(name)) fields.name = "Enter a workspace name of 1–160 characters.";
  if (slug.length < 3 || slug.length > 63 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) fields.slug = "Use 3–63 lowercase letters, numbers and single hyphens.";
  return { valid: !Object.keys(fields).length, fields, data: { name, slug } };
}
