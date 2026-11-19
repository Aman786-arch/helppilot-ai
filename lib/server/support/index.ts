import "server-only";
import { getDb } from "../db";
import { requireAuthenticatedUser } from "../auth/session";
import { createSupportService } from "./service";
export function supportService() { return createSupportService(getDb(), requireAuthenticatedUser); }
