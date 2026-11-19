import { disabledGuestResponse } from "@/lib/server/guest-chat/gate";

// Hard-disabled before params, cookies, body, protocol factory, Prisma or environment configuration.
// No HTTP method can reach guest services, even on localhost development.
export const GET = disabledGuestResponse;
export const POST = disabledGuestResponse;
export const PUT = disabledGuestResponse;
export const PATCH = disabledGuestResponse;
export const DELETE = disabledGuestResponse;
export const OPTIONS = disabledGuestResponse;
export const HEAD = disabledGuestResponse;
