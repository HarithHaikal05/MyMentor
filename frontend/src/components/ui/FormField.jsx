// Labelled form control with guidance, optional counter, and inline error.
// Usage:
//   <FormField id="email" label="Email" hint="Your USM address" error={errors.email}>
//     {(field) => <input id="email" className="mm-input" {...field.inputProps} />}
//   </FormField>
export default function FormField({
  id,
  label,
  hint,
  error,
  required = false,
  meta,
  className = '',
  children,
}) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={`mm-field ${className}`.trim()}>
      <label htmlFor={id}>
        {label}
        {required && (
          <span className="mm-required" aria-hidden="true">
            {' '}
            *
          </span>
        )}
      </label>

      {(hint || meta) && (
        <div className="mm-field-meta">
          {hint && (
            <p className="mm-field-hint" id={hintId}>
              {hint}
            </p>
          )}
          {meta}
        </div>
      )}

      {children({
        describedBy,
        invalid: Boolean(error),
        inputProps: {
          id,
          'aria-invalid': error ? 'true' : undefined,
          'aria-describedby': describedBy,
        },
      })}

      {error && (
        <p className="mm-field-error" id={errorId} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
