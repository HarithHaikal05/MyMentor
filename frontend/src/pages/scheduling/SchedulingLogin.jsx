import { useState } from 'react';
import AuthShell from '../../components/ui/AuthShell';
import FormField from '../../components/ui/FormField';
import PasswordField from '../../components/ui/PasswordField';
import Callout from '../../components/ui/Callout';
import { loginUser } from '../../services/schedulingApi';

export default function SchedulingLogin({ onLogin, lecturer, notice = '' }) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  function focusField(id) {
    const target = document.getElementById(id);
    if (target && typeof target.focus === 'function') target.focus();
  }

  function validate() {
    return {
      identifier: identifier.trim() ? '' : 'Enter your username or USM email address.',
      password: password ? '' : 'Enter your password.',
    };
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const nextErrors = validate();
    setFieldErrors(nextErrors);

    if (nextErrors.identifier || nextErrors.password) {
      focusField(nextErrors.identifier ? 'identifier' : 'password');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const expectedRole = lecturer ? 'lecturer' : 'student';
      const user = await loginUser(identifier.trim(), password, expectedRole);
      setPassword('');
      onLogin(user);
    } catch (err) {
      setError({
        message: err.message || 'Unable to sign in.',
        code: err.code,
        email: err.data?.email || '',
        actualRole: err.data?.actual_role || '',
      });
      if (err.fields) setFieldErrors(err.fields);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title={lecturer ? 'Lecturer sign in' : 'Student sign in'}
      subtitle="Sign in to manage your academic consultations."
      switchRole={
        <a
          className={
            lecturer
              ? 'pub-btn pub-btn-ghost pub-btn-sm'
              : 'pub-btn pub-btn-gold pub-btn-sm'
          }
          href={lecturer ? '#login' : '#lecturer-login'}
        >
          {lecturer ? 'Student' : 'Lecturer'} sign in
        </a>
      }
      asideTitle={
        <>
          Academic mentoring
          <br />
          <span>at USM</span>
        </>
      }
      asidePoints={[]}
      footer={
        !lecturer && (
          <p className="mm-auth-note">
            New to MyMentor?{' '}
            <a className="mm-inline-link" href="#signup">
              Create a student account
            </a>
          </p>
        )
      }
    >
      {notice && <Callout tone="success">{notice}</Callout>}

      <form className="mm-auth-form" onSubmit={handleSubmit} noValidate>
        <FormField
          id="identifier"
          label="Username or USM email"
          error={fieldErrors.identifier}
          required
        >
          {({ describedBy, invalid }) => (
            <input
              id="identifier"
              name="username"
              className="mm-input"
              type="text"
              autoComplete="username"
              placeholder="Username or email address"
              value={identifier}
              onChange={(event) => {
                setIdentifier(event.target.value);
                setFieldErrors((previous) => ({ ...previous, identifier: '' }));
              }}
              disabled={loading}
              aria-invalid={invalid ? 'true' : undefined}
              aria-describedby={describedBy}
            />
          )}
        </FormField>

        <FormField id="password" label="Password" error={fieldErrors.password} required>
          {({ describedBy, invalid }) => (
            <PasswordField
              id="password"
              name="password"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                setFieldErrors((previous) => ({ ...previous, password: '' }));
              }}
              autoComplete="current-password"
              placeholder="Enter your password"
              disabled={loading}
              invalid={invalid}
              describedBy={describedBy}
            />
          )}
        </FormField>

        {error && (
          <Callout tone="error" title="We could not sign you in">
            <p>{error.message}</p>

            {error.code === 'wrong_portal' && (
              <p className="mm-auth-note">
                <a
                  className="mm-inline-link"
                  href={error.actualRole === 'lecturer' ? '#lecturer-login' : '#login'}
                >
                  Switch to {error.actualRole === 'lecturer' ? 'Lecturer' : 'Student'} sign in
                </a>
              </p>
            )}

            {error.code === 'email_not_verified' && (
              <p className="mm-auth-note">
                If you just registered, your account may still be waiting for administrator
                approval.
              </p>
            )}

            {error.code === 'invalid_credentials' && (
              <p className="mm-auth-note">
                If you have forgotten your password, contact your programme administrator for help.
              </p>
            )}
          </Callout>
        )}

        <p className="mm-auth-note">
          <a className="mm-inline-link" href="#forgot-password">
            Forgot your password?
          </a>
        </p>
        <button
          type="submit"
          className={'mm-button mm-auth-submit' + (lecturer ? ' mm-button-gold' : '')}
          disabled={loading}
        >
          {loading ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </AuthShell>
  );
}
