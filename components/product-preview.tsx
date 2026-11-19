import { Icon } from "./icon";

export function ProductPreview() {
  return (
    <figure className="hero-product" id="product" aria-label="Illustrative AI support and human handoff flow">
      <div className="preview-orbit" aria-hidden="true" />
      <div className="floating-activity"><span className="activity-spark"><Icon name="sparkles" size={17} /></span><span>A little intelligence.<br /><strong>A lot of heart.</strong></span><span className="activity-dots" aria-hidden="true"><i /><i /><i /></span></div>
      <div className="support-preview">
        <div className="preview-window-bar"><span className="window-dots" aria-hidden="true"><i /><i /><i /></span><span>THE HUMAN SIDE OF AI</span><Icon name="sparkles" size={15} /></div>
        <div className="preview-person"><span className="avatar peach">JL</span><div><strong>Jamie Lee</strong><span>A question about my workspace</span></div><span className="preview-status">Open</span></div>
        <div className="preview-customer"><span className="preview-message-label">JAMIE · CUSTOMER</span><p>Can I move our projects without losing all the history? We’ve just set up a new workspace.</p></div>
        <div className="preview-answer"><div className="preview-answer-heading"><Icon name="sparkles" size={17} /><strong>HelpPilot suggestion</strong><span>Sample</span></div><p>Absolutely, Jamie. Move your project from its Settings menu, and your project history comes along with it. Happy to walk you through it!</p><div className="preview-source"><Icon name="book" size={13} /> Illustrative source: workspace guide</div></div>
        <div className="preview-handoff"><span className="avatar agent-avatar">YO</span><div><strong>A human makes it personal.</strong><span>Review, add your voice, then reply.</span></div><span className="handoff-check"><Icon name="check" size={15} /></span></div>
      </div>
      <div className="floating-context"><span className="context-icon"><Icon name="users" size={19} /></span><span>AI lends a hand.<br /><strong>You lead the conversation.</strong></span></div>
      <figcaption>Illustrative product vision · Prewritten content, no live AI</figcaption>
    </figure>
  );
}
