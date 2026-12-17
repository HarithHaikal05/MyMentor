import { useEffect, useState } from 'react';
import AuthShell from '../../components/ui/AuthShell';
import FormField from '../../components/ui/FormField';
import ErrorSummary from '../../components/ui/ErrorSummary';
import Callout from '../../components/ui/Callout';
import LoadingSkeleton from '../../components/ui/LoadingSkeleton';
import { useForm } from '../../lib/useForm';
import { validateEmail } from '../../lib/validation';
import { resendVerificationEmail, verifyEmail } from '../../services/schedulingApi';

export default function VerifyEmail({ token = '' }) {
  const [state, setState] = useState(token ? 'checking' : 'missing');
  const [message, setMessage] = useState('');

  const resend = useForm({
    initialValues: { email: '' },
    validate(values) {
      return { email: validateEmail(values.email) };
    },
    async onSubmit(values) {
      const response = await resendVerificationEmail(values.email.trim());
      setMessage(
        response.detail || 'If an unverified account exists, a new link is on its way.',
      );
      setState('resent');
    },
  });

  useEffect(() => {
    if (!token) return;

    let cancelled = false;

    verifyEmail(token)
      .then((data) => {
        if (cancelled) return;
        setMessage(data.detail || 'Your email is verified.');
        setState('success');
      })
      .catch((error) => {
        if (cancelled) return;
        setMessage(error.message || 'We could not verify this link.');
        setState(error.code === 'token_expired' ? 'expired' : 'error');
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  const needsResend = state === 'expired' || state === 'error' || state === 'missing';

  return (
    <AuthShell
      title={
        state === 'success'
          ? 'Your email is verified'
          : needsResend
            ? 'Verify your email'
            : 'Verifying your email'
      }
      subtitle="Email verification keeps your MyMentor account secure."
    >
      {state === 'checking' && (
        <>
          <LoadingSkeleton rows={2} label="Checking your verification link" />
          <p className="mm-auth-note">This only takes a moment.</p>
        </>
      )}

      {state === 'success' && (
        <>
          <Callout tone="success" title="All set">
            {message}
          </Callout>
          <div className="mm-auth-actions">
            <a className="mm-button" href="#login?verified=1">
              Continue to sign in
            </a>
          </div>
        </>
      )}

      {needsResend && (
        <>
          <Callout tone="warning" title="This link could not be used">
            {state === 'missing'
              ? 'This page needs a verification link. Open the link from your email, or request a new one below.'
              : message}
          </Callout>

          <p className="mm-auth-note">
            Enter the email address you signed up with and we will send a fresh link.
          </p>

          <ErrorSummary errors={resend.errors} />

          <form className="mm-auth-form" onSubmit={resend.handleSubmit} noValidate>
            <FormField
              id="resend-email"
              label="USM email address"
              error={resend.fieldError('email')}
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
                  value={resend.values.email}
                  onChange={resend.handleChange}
                  onBlur={resend.handleBlur}
                  disabled={resend.submitting}
                />
              )}
            </FormField>

            {resend.formError && <Callout tone="error">{resend.formError}</Callout>}

            <button
              type="submit"
              className="mm-button mm-auth-submit"
              disabled={resend.submitting}
            >
              {resend.submitting ? 'Sending…' : 'Send a new verification link'}
            </button>
          </form>

          {state === 'resent' && (
            <Callout tone="success" title="Check your inbox">
              {message}
            </Callout>
          )}

          <p className="mm-auth-note">
            Already verified?{' '}
            <a className="mm-inline-link" href="#login">
              Sign in
            </a>
          </p>
        </>
      )}
    </AuthShell>
  );
}
