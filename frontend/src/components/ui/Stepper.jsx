// Accessible, compact progress indicator for multi-step flows.
export default function Stepper({ steps = [], current = 0 }) {
  return (
    <ol className="mm-stepper" aria-label="Progress">
      {steps.map((step, index) => {
        const state =
          index < current ? 'complete' : index === current ? 'current' : 'upcoming';

        return (
          <li key={step} className={`mm-step mm-step-${state}`}>
            <span className="mm-step-marker" aria-hidden="true">
              {state === 'complete' ? '✓' : index + 1}
            </span>
            <span className="mm-step-label">
              {step}
              {state === 'current' && <span className="mm-sr-only"> (current step)</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
