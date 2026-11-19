"use client";

import { useEffect, useRef } from "react";
import type { Conversation } from "@/lib/demo-data";
import { Icon } from "../icon";

export function CustomerDetails({ conversation, open, onClose }: { conversation: Conversation; open: boolean; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog id="customer-details" ref={dialogRef} className="customer-drawer" aria-labelledby="customer-details-title" onCancel={onClose} onClose={onClose} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="drawer-content">
        <header className="drawer-header"><h2 id="customer-details-title">Customer details</h2><button className="icon-button" onClick={onClose} aria-label="Close customer details"><Icon name="close" /></button></header>
        <div className="customer-profile"><span className={`avatar avatar-xl ${conversation.color}`}>{conversation.initials}</span><h3>{conversation.name}</h3><p>{conversation.company}</p><span className="neutral-badge">{conversation.plan}</span></div>
        <dl className="customer-fields"><div><dt>Email address</dt><dd>{conversation.email}</dd></div><div><dt>Location</dt><dd>{conversation.location}</dd></div><div><dt>Customer since</dt><dd>{conversation.customerSince}</dd></div></dl>
        <section className="drawer-section"><h3>Conversation</h3><dl className="metadata-fields"><div><dt>Status</dt><dd className={`status-badge ${conversation.status}`}>{conversation.status === "open" ? "Open" : "Resolved"}</dd></div><div><dt>Priority</dt><dd className={`priority-${conversation.priority.toLowerCase()}`}><Icon name="flag" size={14} />{conversation.priority}</dd></div><div><dt>Assigned to</dt><dd>You</dd></div><div><dt>Reference</dt><dd>{conversation.id}</dd></div><div><dt>Category</dt><dd>{conversation.category}</dd></div></dl></section>
        <p className="drawer-demo-note"><Icon name="info" size={17} />Fictional customer information, provided for this demo.</p>
      </div>
    </dialog>
  );
}
