export type GuestMessage = { id: string; content: string; senderType: "CUSTOMER" | "AGENT" | "SYSTEM"; senderName: string; createdAt: string };
export type GuestHistory = { workspaceName: string; customerName: string; subject: string; status: "OPEN" | "PENDING" | "RESOLVED"; messages: GuestMessage[]; older: string | null };
