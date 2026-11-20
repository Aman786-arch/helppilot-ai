export const supportStatuses = ["OPEN", "PENDING", "RESOLVED"] as const;
export type SupportStatus = typeof supportStatuses[number];
export type SupportFormState = { error?: string; fields?: Record<string, string>; success?: string };
export class SupportLimitedError extends Error { constructor() { super("Please wait a minute before making more changes."); } }
export class SupportInputError extends Error {
  constructor(public fields: Record<string, string>) { super("Check the supplied support details."); }
}
export function supportRecord(input: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(input).some(key => !allowed.includes(key))) throw new SupportInputError({ form: "Unexpected fields were supplied." });
  if (Object.values(input).some(value => value !== undefined && typeof value !== "string")) throw new SupportInputError({ form: "Supply text values only." });
}
function text(value: unknown) { return typeof value === "string" ? value : ""; }
export function customerInput(input: Record<string, unknown>) {
  supportRecord(input, ["name", "email", "phone"]);
  const name = text(input.name).trim(), email = text(input.email).trim().toLowerCase(), phone = text(input.phone).trim();
  const fields: Record<string, string> = {};
  if (!name || name.length > 160 || /[\x00-\x1f]/.test(name)) fields.name = "Enter a customer name of 1–160 characters.";
  if (email.length > 320 || !/^[^\s@\x00-\x1f]+@[^\s@\x00-\x1f]+\.[^\s@\x00-\x1f]+$/.test(email)) fields.email = "Enter a valid email address.";
  if (phone.length > 40 || /[\x00-\x1f]/.test(phone)) fields.phone = "Use up to 40 characters for the phone number.";
  if (Object.keys(fields).length) throw new SupportInputError(fields);
  return { name, email, phone: phone || null };
}
export function messageInput(input: Record<string, unknown>) {
  supportRecord(input, ["content"]);
  const content = text(input.content);
  if (!content.trim() || content.length > 5000 || content.includes("\0")) throw new SupportInputError({ content: "Enter a nonblank message of up to 5,000 characters." });
  return content;
}
export function conversationInput(input: Record<string, unknown>) {
  supportRecord(input, ["customerMode", "customerId", "name", "email", "phone", "subject", "content"]);
  const subject = text(input.subject).trim();
  if (!subject || subject.length > 240 || /[\x00-\x1f]/.test(subject)) throw new SupportInputError({ subject: "Enter a subject of 1–240 characters." });
  if (!["existing", "new"].includes(text(input.customerMode))) throw new SupportInputError({ customerMode: "Choose a customer." });
  const content = text(input.content);
  if (content) messageInput({ content });
  const isNew = input.customerMode === "new";
  if (isNew && input.customerId) throw new SupportInputError({ customerId: "Choose one customer source." });
  if (!isNew && [input.name, input.email, input.phone].some(value => value !== undefined && value !== "")) throw new SupportInputError({ form: "Choose one customer source." });
  return { subject, content, customerMode: isNew ? "new" as const : "existing" as const,
    customerId: text(input.customerId), customer: isNew ? customerInput({ name: input.name, email: input.email, phone: input.phone }) : null };
}
export function statusInput(input: Record<string, unknown>): SupportStatus {
  supportRecord(input, ["status"]);
  if (!supportStatuses.includes(input.status as SupportStatus)) throw new SupportInputError({ status: "Choose Open, Pending or Resolved." });
  return input.status as SupportStatus;
}
