export type ReplySuggestion = { draft?: string; error?: string };
export type ReplyContext = {
  subject: string;
  status: string;
  messages: { id: string; senderType: string; content: string }[];
};