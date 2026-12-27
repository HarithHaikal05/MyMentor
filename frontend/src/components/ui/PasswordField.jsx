import { useState } from 'react';

// Password input with show/hide toggle and a gentle Caps Lock hint.
export default function PasswordField({
  id,
  name,
  value,
  onChange,
  onBlur,
  placeholder = 'Enter your password',
  autoComplete = 'current-password',
  disabled = false,
  invalid = false,
  describedBy,
}) {
  const [visible, setVisible] = useState(false);
  const [capsLock, setCapsLock] = useState(false);

  function checkCapsLock(event) {
    if (typeof event.getModifierState === 'function') {
      setCapsLock(event.getModifierState('CapsLock'));
    }
  }

  return (
    <div className="mm-password-field">
      <div className="mm-password-control">
        <input
          id={id}
          name={name}
          className="mm-input mm-password-input"
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={onChange}
          onBlur={(event) => {
            setCapsLock(false);
            onBlur?.(event);
          }}
          onKeyDown={checkCapsLock}
          onKeyUp={checkCapsLock}
          placeholder={placeholder}
          autoComplete={autoComplete}
          disabled={disabled}
          aria-invalid={invalid ? 'true' : undefined}
          aria-describedby={describedBy}
        />

        <button
          type="button"
          className="mm-password-toggle"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
          disabled={disabled}
        >
          {visible ? 'Hide' : 'Show'}
        </button>
      </div>

      {capsLock && (
        <p className="mm-caps-hint" role="status">
          Caps Lock is on.
        </p>
      )}
    </div>
  );
}
