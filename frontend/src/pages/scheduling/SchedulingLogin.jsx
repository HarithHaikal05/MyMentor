
import { useState } from 'react';
import { loginUser } from '../../services/schedulingApi';

export default function SchedulingLogin({
  onLogin,
}) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();

    setError('');
    setLoading(true);

    try {
      const user = await loginUser(
        username,
        password
      );

      setPassword('');
      onLogin(user);

    } catch (err) {
      setError(
        err.message || 'Unable to sign in.'
      );

    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mm-login-page">

      <section className="mm-login-card">

        <div className="mm-login-brand">
          MyMentor
        </div>

        <div className="mm-login-heading">
          <h1>Welcome back</h1>

          <p>USM Academic Mentoring</p>
        </div>

        <form
          className="mm-stack"
          onSubmit={handleSubmit}
        >

          <div className="mm-field">

            <label htmlFor="username">
              Username
            </label>

            <input
              id="username"
              className="mm-input"
              type="text"
              placeholder="Enter your username"
              autoComplete="username"
              value={username}
              onChange={(event) =>
                setUsername(event.target.value)
              }
              disabled={loading}
              required
            />

          </div>

          <div className="mm-field">

            <label htmlFor="password">
              Password
            </label>

            <input
              id="password"
              className="mm-input"
              type="password"
              placeholder="Enter your password"
              autoComplete="current-password"
              value={password}
              onChange={(event) =>
                setPassword(event.target.value)
              }
              disabled={loading}
              required
            />

          </div>

          {error && (
            <p
              className="mm-error"
              role="alert"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            className="mm-button mm-login-button"
            disabled={loading}
          >
            {loading ? 'Signing in...' : 'Sign in'}
          </button>

        </form>

        <p className="mm-login-footer">
          MyMentor development portal
        </p>

      </section>

    </main>
  );
}
