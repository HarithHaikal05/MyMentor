import { useState } from 'react';
import {
  ChevronDown,
  Monitor,
  Moon,
  PanelTop,
  PanelTopClose,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import AuthShell from '../../components/ui/AuthShell';
import FormField from '../../components/ui/FormField';
import PasswordField from '../../components/ui/PasswordField';
import ErrorSummary from '../../components/ui/ErrorSummary';
import Callout from '../../components/ui/Callout';
import { useForm } from '../../lib/useForm';
import { useTheme } from '../../lib/theme';
import { useNavBehavior } from '../../lib/navBehavior';
import {
  passwordChecks,
  validatePassword,
  validatePasswordConfirm,
  validateRequired,
} from '../../lib/validation';
import { changePassword } from '../../services/schedulingApi';

const ROLE_LABELS = {
  student: 'Student',
  lecturer: 'Lecturer',
  admin: 'Administrator',
};

const HOME_BY_ROLE = {
  student: '#dashboard',
  lecturer: '#dashboard',
  admin: '#admin-settings',
};

const CHECK_LABELS = [
  ['length', 'At least 8 characters'],
  ['letter', 'Includes a letter'],
  ['number', 'Includes a number'],
];

const THEME_OPTIONS = [
  { value: 'light', label: 'Light', description: 'Bright frosted surfaces', Icon: Sun },
  { value: 'dark', label: 'Dark', description: 'Low-glare night palette', Icon: Moon },
  { value: 'system', label: 'Follow system', description: 'Match your device setting', Icon: Monitor },
];

const NAV_OPTIONS = [
  {
    value: 'always',
    label: 'Always show',
    description: 'Keep the top navigation bar pinned',
    Icon: PanelTop,
  },
  {
    value: 'auto-hide',
    label: 'Auto-hide',
    description: 'Hide when scrolling; hover top edge to show',
    Icon: PanelTopClose,
  },
];

export default function Account({ user }) {
  const [changed, setChanged] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const { mode: themeMode, resolved: resolvedTheme, setMode: setThemeMode } = useTheme();
  const { mode: navBehavior, setMode: setNavBehavior } = useNavBehavior();
  const normalizedRole = (user?.role || '').toLowerCase();
  const canToggleTheme = normalizedRole === 'student' || normalizedRole === 'lecturer';

  const form = useForm({
    initialValues: {
      current_password: '',
      password: '',
      password_confirm: '',
    },
    validate(values) {
      return {
        current_password: validateRequired(values.current_password, 'Enter your current password.'),
        password: validatePassword(values.password),
        password_confirm: validatePasswordConfirm(values.password, values.password_confirm),
      };
    },
    async onSubmit(values) {
      await changePassword(values);
      setChanged(true);
      form.reset();
    },
  });

  const checks = passwordChecks(form.values.password);
  const Shell = user.role === 'admin' ? AuthShell : Profile;
  const home = HOME_BY_ROLE[user.role] || '#dashboard';

  return (
    <Shell
      title="Your account"
      subtitle="Review your details and keep your password up to date."
      asideProfile={{
        name: user.name || user.username,
        label: ROLE_LABELS[user.role] || user.role,
      }}
      asideTitle="Your MyMentor account."
      asidePoints={[
        'Your name and email come from your student or staff record.',
        'Your academic advisor is assigned by your programme administrator.',
        'You can change your password at any time.',
      ]}
      footer={
        <a className="mm-button mm-button-secondary mm-auth-submit" href={home}>
          Back to my portal
        </a>
      }
    >
      <dl className="mm-account-list">
        <div>
          <dt>Name</dt>
          <dd>{user.name || user.username}</dd>
        </div>
        <div>
          <dt>Username</dt>
          <dd>{user.username}</dd>
        </div>
        <div>
          <dt>Email</dt>
          <dd>{user.email || 'Not provided'}</dd>
        </div>
        <div>
          <dt>Role</dt>
          <dd>{ROLE_LABELS[user.role] || user.role}</dd>
        </div>
        <div>
          <dt>Email status</dt>
          <dd>
            <span className={`mm-status ${user.email_verified ? 'mm-status-completed' : 'mm-status-incomplete'}`}>
              {user.email_verified ? 'Approved' : 'Awaiting approval'}
            </span>
          </dd>
        </div>
        {user.role === 'student' && (
          <div>
            <dt>Academic advisor</dt>
            <dd>
              {user.assigned_advisor ? (
                <>
                  {user.assigned_advisor.name}
                  {user.assigned_advisor.email && (
                    <span className="mm-muted"> · {user.assigned_advisor.email}</span>
                  )}
                </>
              ) : (
                'Not assigned yet'
              )}
            </dd>
          </div>
        )}
      </dl>

      {canToggleTheme && (
        <>
          <hr className="mm-auth-divider" />
          <div className="mm-more-options">
            <button
              type="button"
              className={'mm-more-options-trigger' + (moreOpen ? ' is-open' : '')}
              aria-expanded={moreOpen}
              aria-controls="account-more-options"
              onClick={() => setMoreOpen((open) => !open)}
            >
              <span className="mm-more-options-label">
                <SlidersHorizontal size={17} aria-hidden="true" />
                <span>More options</span>
              </span>
              <ChevronDown
                size={18}
                className={'mm-more-options-chevron' + (moreOpen ? ' is-open' : '')}
                aria-hidden="true"
              />
            </button>

            {moreOpen && (
              <div id="account-more-options" className="mm-more-options-body">
                <div className="mm-theme-section">
                  <div className="mm-theme-head">
                    <h3>Appearance</h3>
                    <p>Choose how MyMentor looks on this device.</p>
                  </div>

                  <div
                    className="mm-theme-grid"
                    role="radiogroup"
                    aria-label="Theme preference"
                  >
                    {THEME_OPTIONS.map((option) => {
                      const Icon = option.Icon;
                      const active = themeMode === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          className={'mm-theme-option' + (active ? ' is-active' : '')}
                          onClick={() => setThemeMode(option.value)}
                        >
                          <span className="mm-theme-icon" aria-hidden="true">
                            <Icon size={18} />
                          </span>
                          <span className="mm-theme-copy">
                            <strong>{option.label}</strong>
                            <small>{option.description}</small>
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <p className="mm-theme-hint">
                    {themeMode === 'system'
                      ? `Following your device setting (currently ${resolvedTheme === 'dark' ? 'Dark' : 'Light'} mode).`
                      : `Using ${themeMode === 'dark' ? 'Dark' : 'Light'} mode on this browser.`}
                  </p>
                </div>

                <hr className="mm-auth-divider mm-options-divider" />

                <div className="mm-theme-section">
                  <div className="mm-theme-head">
                    <h3>Navigation bar</h3>
                    <p>Choose whether the top navigation bar stays pinned or auto-hides.</p>
                  </div>

                  <div
                    className="mm-theme-grid mm-theme-grid-two"
                    role="radiogroup"
                    aria-label="Navigation bar behavior"
                  >
                    {NAV_OPTIONS.map((option) => {
                      const Icon = option.Icon;
                      const active = navBehavior === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          className={'mm-theme-option' + (active ? ' is-active' : '')}
                          onClick={() => setNavBehavior(option.value)}
                        >
                          <span className="mm-theme-icon" aria-hidden="true">
                            <Icon size={18} />
                          </span>
                          <span className="mm-theme-copy">
                            <strong>{option.label}</strong>
                            <small>{option.description}</small>
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <p className="mm-theme-hint">
                    {navBehavior === 'auto-hide'
                      ? 'The bar hides smoothly while scrolling or idle and reappears when you hover near the top edge or scroll up.'
                      : 'The top navigation bar will remain visible while scrolling.'}
                  </p>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      <hr className="mm-auth-divider" />

      <h2 className="mm-auth-subheading">Change password</h2>

      {changed && (
        <Callout tone="success" title="Password updated">
          Your new password is active from now on.
        </Callout>
      )}

      <ErrorSummary errors={form.errors} />

      <form className="mm-auth-form" onSubmit={form.handleSubmit} noValidate>
        <FormField
          id="current_password"
          label="Current password"
          error={form.fieldError('current_password')}
          required
        >
          {({ describedBy, invalid }) => (
            <PasswordField
              id="current_password"
              name="current_password"
              value={form.values.current_password}
              onChange={form.handleChange}
              onBlur={form.handleBlur}
              autoComplete="current-password"
              placeholder="Enter your current password"
              disabled={form.submitting}
              invalid={invalid}
              describedBy={describedBy}
            />
          )}
        </FormField>

        <FormField
          id="account-new-password"
          label="New password"
          error={form.fieldError('password')}
          required
        >
          {({ describedBy, invalid }) => (
            <PasswordField
              id="account-new-password"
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
          id="account-confirm-password"
          label="Confirm new password"
          error={form.fieldError('password_confirm')}
          required
        >
          {({ describedBy, invalid }) => (
            <PasswordField
              id="account-confirm-password"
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
    </Shell>
  );
}

function Profile({ title, children, footer }) {
  return <section className="panel stack"><h1>{title}</h1>{children}{footer}</section>;
}
