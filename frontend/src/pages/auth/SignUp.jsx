import { useState } from 'react';
import AuthShell from '../../components/ui/AuthShell';
import FormField from '../../components/ui/FormField';
import PasswordField from '../../components/ui/PasswordField';
import ErrorSummary from '../../components/ui/ErrorSummary';
import Callout from '../../components/ui/Callout';
import Stepper from '../../components/ui/Stepper';
import { useForm } from '../../lib/useForm';
import {
  passwordChecks,
  validateName,
  validatePassword,
  validatePasswordConfirm,
  validateUsername,
  validateUsmEmail,
} from '../../lib/validation';
import {
  SIGNUP_EMAIL_DOMAINS,
  signUp,
} from '../../services/schedulingApi';

const STEPS = ['Your details', 'Submitted'];

const CHECK_LABELS = [
  ['length', 'At least 8 characters'],
  ['letter', 'Includes a letter'],
  ['number', 'Includes a number'],
];

export default function SignUp({ notice = '' }) {
  const [step, setStep] = useState(0);
  const [submittedEmail, setSubmittedEmail] = useState('');

  const form = useForm({
    initialValues: {
      full_name: '',
      email: '',
      username: '',
      password: '',
      password_confirm: '',
      agree_terms: false,
    },
    validate(values) {
      return {
        full_name: validateName(values.full_name),
        email: validateUsmEmail(values.email, SIGNUP_EMAIL_DOMAINS),
        username: validateUsername(values.username),
        password: validatePassword(values.password),
        password_confirm: validatePasswordConfirm(values.password, values.password_confirm),
        agree_terms: values.agree_terms
          ? null
          : 'Please confirm that your details are correct to continue.',
      };
    },
    async onSubmit(values) {
      const response = await signUp({
        full_name: values.full_name.trim(),
        email: values.email.trim(),
        username: values.username.trim(),
        password: values.password,
        password_confirm: values.password_confirm,
        agree_terms: values.agree_terms,
      });

      setSubmittedEmail(response.email || values.email);
      setStep(1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
  });

  const checks = passwordChecks(form.values.password);

  if (step === 1) {
    return (
      <AuthShell
        title="Account submitted"
        subtitle={`We received your registration for ${submittedEmail}.`}
        footer={
          <a className="mm-button mm-button-secondary mm-auth-submit" href="#login">
            Back to sign in
          </a>
        }
      >
        <Stepper steps={STEPS} current={1} />

        <Callout tone="info" title="Waiting for administrator approval">
          <p>
            Your account has been created. An administrator will review it before you can
            sign in. Once approved, come back here and sign in with your username or USM
            email.
          </p>
        </Callout>

        {notice && <Callout tone="warning">{notice}</Callout>}

        <p className="mm-auth-note">
          Your academic advisor will be assigned by your programme administrator after
          approval.
        </p>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Create your account"
      subtitle="Students can sign up with a USM email address. An administrator will review your account before you can sign in."
    >
      <Stepper steps={STEPS} current={0} />

      {notice && <Callout tone="warning">{notice}</Callout>}

      <ErrorSummary errors={form.errors} />

      <form className="mm-auth-form" onSubmit={form.handleSubmit} noValidate>
        <FormField
          id="full_name"
          label="Full name"
          hint="Use the name on your student record, e.g. Nur Aisyah Rahman."
          error={form.fieldError('full_name')}
          required
        >
          {({ inputProps, invalid }) => (
            <input
              {...inputProps}
              className="mm-input"
              name="full_name"
              type="text"
              autoComplete="name"
              value={form.values.full_name}
              onChange={form.handleChange}
              onBlur={form.handleBlur}
              aria-invalid={invalid ? 'true' : undefined}
              disabled={form.submitting}
            />
          )}
        </FormField>

        <FormField
          id="email"
          label="USM email address"
          hint={`For example name@${SIGNUP_EMAIL_DOMAINS[0] || 'usm.my'}.`}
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

        <FormField
          id="username"
          label="Username"
          hint="This is how you will sign in. Letters, numbers and @ . + - _ are allowed."
          error={form.fieldError('username')}
          required
        >
          {({ inputProps }) => (
            <input
              {...inputProps}
              className="mm-input"
              name="username"
              type="text"
              autoComplete="username"
              value={form.values.username}
              onChange={form.handleChange}
              onBlur={form.handleBlur}
              disabled={form.submitting}
            />
          )}
        </FormField>

        <FormField
          id="password"
          label="Password"
          error={form.fieldError('password')}
          required
        >
          {({ describedBy, invalid }) => (
            <PasswordField
              id="password"
              name="password"
              value={form.values.password}
              onChange={form.handleChange}
              onBlur={form.handleBlur}
              autoComplete="new-password"
              placeholder="Create a password"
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
          id="password_confirm"
          label="Confirm password"
          error={form.fieldError('password_confirm')}
          required
        >
          {({ describedBy, invalid }) => (
            <PasswordField
              id="password_confirm"
              name="password_confirm"
              value={form.values.password_confirm}
              onChange={form.handleChange}
              onBlur={form.handleBlur}
              autoComplete="new-password"
              placeholder="Re-enter your password"
              disabled={form.submitting}
              invalid={invalid}
              describedBy={describedBy}
            />
          )}
        </FormField>

        <label className="mm-checkbox">
          <input
            id="agree_terms"
            type="checkbox"
            name="agree_terms"
            checked={form.values.agree_terms}
            onChange={form.handleChange}
            disabled={form.submitting}
            aria-invalid={form.fieldError('agree_terms') ? 'true' : undefined}
            aria-describedby={
              form.fieldError('agree_terms') ? 'agree_terms-error' : undefined
            }
          />
          <span>
            I confirm my details are correct and agree to use MyMentor for academic
            mentoring.
          </span>
        </label>
        {form.fieldError('agree_terms') && (
          <p className="mm-field-error" id="agree_terms-error" role="alert">
            {form.fieldError('agree_terms')}
          </p>
        )}

        {form.formError && <Callout tone="error">{form.formError}</Callout>}

        <button type="submit" className="mm-button mm-auth-submit" disabled={form.submitting}>
          {form.submitting ? 'Creating your account…' : 'Create account'}
        </button>
      </form>

      <p className="mm-auth-note">
        Already have an account?{' '}
        <a className="mm-inline-link" href="#login">
          Sign in
        </a>
      </p>
    </AuthShell>
  );
}
