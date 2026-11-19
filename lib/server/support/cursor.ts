import { isUuid } from "../auth/policy";
import { SupportInputError } from "../../support-validation";
export function encodeSupportCursor(date: Date, id: string) { return Buffer.from(JSON.stringify([date.toISOString(), id])).toString("base64url"); }
export function decodeSupportCursor(value?: string) {
  if (!value) return null;
  try {
    if (value.length > 200 || !/^[A-Za-z0-9_-]+$/.test(value)) throw new Error();
    const parts: unknown = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    if (!Array.isArray(parts) || parts.length !== 2 || typeof parts[0] !== "string" || typeof parts[1] !== "string" || !isUuid(parts[1])) throw new Error();
    const date = new Date(parts[0]);
    if (!Number.isFinite(date.getTime()) || date.toISOString() !== parts[0]) throw new Error();
    return { date, id: parts[1].toLowerCase() };
  } catch { throw new SupportInputError({ cursor: "This page link is invalid. Return to the inbox and try again." }); }
}
