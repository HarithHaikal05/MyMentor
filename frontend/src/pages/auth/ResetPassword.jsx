import { useState } from 'react';
import AuthShell from '../../components/ui/AuthShell';
import FormField from '../../components/ui/FormField';
import PasswordField from '../../components/ui/PasswordField';
import ErrorSummary from '../../components/ui/ErrorSummary';
import Callout from '../../components/ui/Callout';
import { useForm } from '../../lib/useForm';
import {
  passwordChecks,
  validatePassword,
  validatePasswordConfirm,
} from '../../lib/validation';
import { confirmPasswordReset } from '../../services/schedulingApi';

const CHECK_LABELS = [
  ['length', 'At least 8 characters'],
  ['letter', 'Includes a letter'],
  ['number', 'Includes a number'],
];

export default function ResetPassword({ uid = '', token = '' }) {
  const [done, setDone] = useState(false);
  const [linkError, setLinkError] = useState('');

  const form = useForm({
    initialValues: { password: '', password_confirm: '' },
    validate(values) {
      return {
        password: validatePassword(values.password),
        password_confirm: validatePasswordConfirm(values.password, values.password_confirm),
      };
    },
    async onSubmit(values) {
      try {
        await confirmPasswordReset({
          uid,
          token,
          password: values.password,
          password_confirm: values.password_confirm,
        });
        setDone(true);
      } catch (error) {
        if (['token_expired', 'invalid_token', 'stale_token'].includes(error.code)) {
          setLinkError(error.message);
          return;
        }
        throw error;
      }
    },
  });

  const checks = passwordChecks(form.values.password);

  if (!uid || !token) {
    return (
      <AuthShell title="Reset link needs attention" subtitle="This link is missing information.">
        <Callout tone="warning" title="This link is incomplete">
          Please open the reset link from your email again, or request a new one.
        </Callout>
        <div className="mm-auth-actions">
          <a className="mm-button" href="#forgot-password">
            Request a new link
          </a>
        </div>
      </AuthShell>
    );
  }

  if (linkError) {
    return (
      <AuthShell
        title="This reset link can no longer be used"
        subtitle="Reset links expire after 60 minutes and can only be used once."
      >
        <Callout tone="warning" title="Request a fresh link">
          {linkError}
        </Callout>
        <div className="mm-auth-actions">
          <a className="mm-button" href="#forgot-password">
            Request a new link
          </a>
        </div>
      </AuthShell>
    );
  }

  if (done) {
    return (
      <AuthShell title="Password updated" subtitle="Your new password is ready to use.">
        <Callout tone="success" title="All set">
          Sign in with your new password to continue.
        </Callout>
        <div className="mm-auth-actions">
          <a className="mm-button" href="#login?reset=1">
            Continue to sign in
          </a>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Choose a new password"
      subtitle="Use at least 8 characters, including a letter and a number."
    >
      <ErrorSummary errors={form.errors} />

      <form className="mm-auth-form" onSubmit={form.handleSubmit} noValidate>
        <FormField
          id="new-password"
          label="New password"
          error={form.fieldError('password')}
          required
        >
          {({ describedBy, invalid }) => (
            <PasswordField
              id="new-password"
              name="password"
              value={form.values.password}
              onChange={form.handleChange}
              onBlur={form.handleBlur}
              autoComplete="new-password"
              placeholder="Enter a new password"
              disabled={form.submitting}
              invalid={invalid}
              describedBy={describedBy}
            />
          )}
        </FormField>

        <ul className="mm-password-checklist" aria-label="Password requirements">
          {CHECK_LABELS.map(([key, label]) => (
            <li key={key} className={checks[key] ? 'is-met' : ''}>
              <span aria-hidden="true">{checks[key] ? '✓' : '○'}</span> {label}
            </li>
          ))}
        </ul>

        <FormField
          id="confirm-new-password"
          label="Confirm new password"
          error={form.fieldError('password_confirm')}
          required
        >
          {({ describedBy, invalid }) => (
            <PasswordField
              id="confirm-new-password"
              name="password_confirm"
              value={form.values.password_confirm}
              onChange={form.handleChange}
              onBlur={form.handleBlur}
              autoComplete="new-password"
              placeholder="Re-enter your new password"
              disabled={form.submitting}
              invalid={invalid}
              describedBy={describedBy}
            />
          )}
        </FormField>

        {form.formError && <Callout tone="error">{form.formError}</Callout>}

        <button type="submit" className="mm-button mm-auth-submit" disabled={form.submitting}>
          {form.submitting ? 'Updating…' : 'Update password'}
        </button>
      </form>

      <p className="mm-auth-note">
        Need a new link?{' '}
        <a className="mm-inline-link" href="#forgot-password">
          Request another reset email
        </a>
      </p>
    </AuthShell>
  );
}
