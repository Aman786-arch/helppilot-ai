import "server-only";
import { getDb } from "../db";
import { requireAuthenticatedUser } from "../auth/session";
import { createSupportService } from "./service";
import { authConfiguration } from "../auth/configuration";
import { allowSharedAgentMutation } from "../guest-chat/shared-controls";
export function supportService() {
  return createSupportService(getDb(), requireAuthenticatedUser, { beforeMutation: async (workspace, actor) => {
    const config = authConfiguration();
    return config.production ? allowSharedAgentMutation(config, workspace, actor) : true;
  } });
}
