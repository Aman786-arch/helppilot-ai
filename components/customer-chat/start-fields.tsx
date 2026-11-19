export function NewCustomerFields({ busy }: { busy: boolean }) {
  return <fieldset disabled={busy}>
    <legend className="sr-only">Start your support conversation</legend>
    <div className="guest-fields">
      <div><label htmlFor="guest-name">Your name</label><input id="guest-name" name="name" autoComplete="name" required maxLength={160} /></div>
      <div><label htmlFor="guest-email">Email address</label><input id="guest-email" name="email" type="email" autoComplete="email" required maxLength={320} /></div>
    </div>
    <label htmlFor="guest-subject">How can we help?</label><input id="guest-subject" name="subject" required maxLength={240} />
    <label htmlFor="guest-first">Your message</label><textarea id="guest-first" name="content" required maxLength={5000} rows={5} />
    <p className="guest-hint">Your email is a contact detail. Access to this conversation stays in this browser’s private cookie.</p>
    <button className="button button-primary" disabled={busy}>{busy ? "Starting chat…" : "Start conversation"}</button>
  </fieldset>;
}
