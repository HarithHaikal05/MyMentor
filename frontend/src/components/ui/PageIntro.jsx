// Page heading used inside the authenticated portal. Pairs a title and short
// explanation with one optional primary action.
export default function PageIntro({ eyebrow, title, description, action, children }) {
  return (
    <div className="mm-page-intro">
      <div className="mm-page-intro-main">
        {eyebrow && <p className="mm-page-eyebrow">{eyebrow}</p>}
        <h2>{title}</h2>
        {description && <p className="mm-page-intro-text">{description}</p>}
        {children}
      </div>
      {action && <div className="mm-page-intro-action">{action}</div>}
    </div>
  );
}
