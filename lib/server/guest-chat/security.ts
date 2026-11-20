import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { customerInput, messageInput, supportRecord, SupportInputError } from "../../support-validation";
import { isUuid } from "../auth/policy";

export const GUEST_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
export class GuestDenied extends Error { constructor() { super("Chat access is unavailable."); } }
export class GuestInvalid extends Error { constructor() { super("Check your details and message, then try again."); } }
export class GuestLimited extends Error { constructor() { super("Please wait before trying again."); } }
export type GuestOperation = "session" | "start" | "messages";
export type GuestControls = {
  distributed?: true;
  attempt(operation: GuestOperation, key?: string, write?: boolean, slug?: string): void | Promise<void>;
  issue(slug: string): string | Promise<string>;
  canStart(slug: string, digest: string): boolean | Promise<boolean>;
  activated(slug: string, digest: string): void | Promise<void>;
};
export function workspaceSlug(value: string) {
  if (typeof value !== "string" || value.length < 3 || value.length > 63 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) throw new GuestDenied();
  return value;
}
export function issueGuestToken() { return randomBytes(32).toString("base64url"); }
export function hashGuestToken(token: string) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token) || Buffer.from(token, "base64url").toString("base64url") !== token || Buffer.from(token, "base64url").length !== 32) throw new GuestDenied();
  return createHash("sha256").update(token).digest("hex");
}
function record(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input) || Object.getPrototypeOf(input) !== Object.prototype) throw new GuestInvalid();
  return input as Record<string, unknown>;
}
function requestId(value: unknown) { if (typeof value !== "string" || !isUuid(value)) throw new GuestInvalid(); return value.toLowerCase(); }
export function guestStartInput(input: unknown) {
  try {
    const data = record(input); supportRecord(data, ["name", "email", "subject", "content", "requestId"]);
    const customer = customerInput({ name: data.name, email: data.email });
    const subject = typeof data.subject === "string" ? data.subject.trim() : "";
    if (!subject || subject.length > 240 || /[\x00-\x1f]/.test(subject)) throw new GuestInvalid();
    return { customer, subject, content: messageInput({ content: data.content }), requestId: requestId(data.requestId) };
  } catch (error) { if (error instanceof SupportInputError) throw new GuestInvalid(); throw error; }
}
export function guestReplyInput(input: unknown) {
  try {
    const data = record(input); supportRecord(data, ["content", "requestId"]);
    return { content: messageInput({ content: data.content }), requestId: requestId(data.requestId) };
  } catch (error) { if (error instanceof SupportInputError) throw new GuestInvalid(); throw error; }
}

/** Single-process development controls. Only digests are retained, never raw tokens or emails. */
export function createGuestControls(now = Date.now) {
  const pending = new Map<string, { slug: string; expires: number }>();
  const buckets = new Map<string, { count: number; expires: number }>();
  function prune() {
    for (const [key, entry] of pending) if (entry.expires <= now()) pending.delete(key);
    for (const [key, entry] of buckets) if (entry.expires <= now()) buckets.delete(key);
  }
  function consume(key: string, maximum: number) {
    prune(); const entry = buckets.get(key);
    if (entry) { entry.count++; if (entry.count > maximum) throw new GuestLimited(); }
    else { if (buckets.size >= 1000) throw new GuestLimited(); buckets.set(key, { count: 1, expires: now() + 60_000 }); }
  }
  return {
    attempt(operation: "session" | "start" | "messages", key?: string, write = false) {
      if (key === undefined) {
        consume("global", 300);
        if (operation === "session") consume("issuance", 30);
        if (operation === "start") consume("starts", 10);
        return;
      }
      consume(`${operation}:${key}`, write ? 30 : 60);
      if (operation === "start") consume(`start:${key}`, 5);
    },
    issue(slug: string) {
      workspaceSlug(slug); prune(); if (pending.size >= 1000) throw new GuestLimited();
      const token = issueGuestToken(); pending.set(hashGuestToken(token), { slug, expires: now() + 10 * 60_000 }); return token;
    },
    canStart(slug: string, digest: string) { prune(); const entry = pending.get(digest); return entry?.slug === slug && entry.expires > now(); },
    activated(slug: string, digest: string) { if (pending.get(digest)?.slug === slug) pending.delete(digest); },
  };
}
