import type { ReplySuggestion } from "./reply-assistant";
/** One client attempt; late resolutions and unmounted consumers are ignored. */
export function requestReplyDraft(request: () => Promise<ReplySuggestion>, accept: (result: ReplySuggestion) => void, duration = 25000) {
  let active = true;
  const expires = Date.now() + duration;
  const finish = (result: ReplySuggestion) => { if (!active) return; active = false; clearTimeout(timer); accept(Date.now() >= expires ? { error: "The suggestion timed out. Check your connection and try again when ready." } : result); };
  const timer = setTimeout(() => finish({ error: "The suggestion timed out. Check your connection and try again when ready." }), duration);
  // Dispatch inside the caller's React transition; never wait on the raw action to clear loading.
  try { request().then(finish, () => finish({ error: "Unable to suggest a reply. Please try again later." })); }
  catch { finish({ error: "Unable to suggest a reply. Please try again later." }); }
  return () => { active = false; clearTimeout(timer); };
}
