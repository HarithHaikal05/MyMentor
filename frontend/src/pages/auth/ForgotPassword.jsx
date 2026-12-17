import { useState } from 'react';
import AuthShell from '../../components/ui/AuthShell';
import FormField from '../../components/ui/FormField';
import ErrorSummary from '../../components/ui/ErrorSummary';
import Callout from '../../components/ui/Callout';
import { useForm } from '../../lib/useForm';
import { validateEmail } from '../../lib/validation';
import { requestPasswordReset } from '../../services/schedulingApi';

export default function ForgotPassword() {
  const [sentTo, setSentTo] = useState('');
  const [devLink, setDevLink] = useState('');

  const form = useForm({
    initialValues: { email: '' },
    validate(values) {
      return { email: validateEmail(values.email) };
    },
    async onSubmit(values) {
      const response = await requestPasswordReset(values.email.trim());
      setSentTo(values.email.trim());
      setDevLink(response.dev_reset_url || '');
    },
  });

  if (sentTo) {
    return (
      <AuthShell
        title="Check your email"
        subtitle="If an account exists for that address, a reset link is on its way."
      >
        <Callout tone="info" title="What happens next">
          <p>
            Open the link in the email within 60 minutes and choose a new password. If you do
            not see it, check your spam folder.
          </p>
        </Callout>

        {devLink && (
          <Callout tone="warning" title="Development shortcut">
            <p>
              Email delivery is in console mode. Open this link to reset now:{' '}
              <a href={devLink} className="mm-inline-link">
                Reset my password
              </a>
            </p>
          </Callout>
        )}

        <div className="mm-auth-actions">
          <a className="mm-button" href="#login">
            Back to sign in
          </a>
        </div>

        <p className="mm-auth-note">
          Sent to {sentTo}.{' '}
          <button
            type="button"
            className="mm-text-button"
            onClick={() => {
              setSentTo('');
              setDevLink('');
              form.reset();
            }}
          >
            Use a different email
          </button>
        </p>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter your USM email address and we will send you a link to choose a new password."
    >
      <ErrorSummary errors={form.errors} />

      <form className="mm-auth-form" onSubmit={form.handleSubmit} noValidate>
        <FormField
          id="reset-email"
          label="USM email address"
          hint="Use the address linked to your MyMentor account."
          error={form.fieldError('email')}
          required
        >
          {({ inputProps }) => (
            <input
              {...inputProps}
              className="mm-input"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              value={form.values.email}
              onChange={form.handleChange}
              onBlur={form.handleBlur}
              disabled={form.submitting}
            />
          )}
        </FormField>

        {form.formError && <Callout tone="error">{form.formError}</Callout>}

        <button type="submit" className="mm-button mm-auth-submit" disabled={form.submitting}>
          {form.submitting ? 'Sending…' : 'Send reset link'}
        </button>
      </form>

      <p className="mm-auth-note">
        Remembered your password?{' '}
        <a className="mm-inline-link" href="#login">
          Sign in
        </a>
      </p>
    </AuthShell>
  );
}
