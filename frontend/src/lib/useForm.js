import { useCallback, useState } from 'react';

function focusFirstInvalidField() {
  // Wait one frame so the error attributes are present in the DOM.
  if (typeof window === 'undefined') return;

  window.setTimeout(() => {
    const target = document.querySelector(
      'form [aria-invalid="true"], [data-form-error="true"]',
    );

    if (target && typeof target.focus === 'function') {
      target.focus();
      target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, 0);
}

/**
 * Small form state helper used by the auth and validation-heavy screens.
 *
 * - `validate(values)` returns a map of field name to message.
 * - `onSubmit(values)` receives clean values; thrown errors with a `fields`
 *   map are merged into the form so server-side validation shows inline.
 */
export function useForm({ initialValues = {}, validate = () => ({}), onSubmit }) {
  const [values, setValues] = useState(initialValues);
  const [touched, setTouched] = useState({});
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const setValue = useCallback((name, value) => {
    setValues((previous) => ({ ...previous, [name]: value }));
    setErrors((previous) => {
      if (!previous[name]) return previous;
      const next = { ...previous };
      delete next[name];
      return next;
    });
    setFormError('');
  }, []);

  const handleChange = useCallback(
    (event) => {
      const { name, value, type, checked } = event.target;
      setValue(name, type === 'checkbox' ? checked : value);
    },
    [setValue],
  );

  const handleBlur = useCallback(
    (event) => {
      const { name } = event.target;
      setTouched((previous) => ({ ...previous, [name]: true }));

      const nextErrors = validate(values);
      setErrors((previous) => ({ ...previous, [name]: nextErrors[name] || '' }));
    },
    [validate, values],
  );

  const fieldError = useCallback(
    (name) => {
      if (!touched[name] && !errors[name]) return '';
      return errors[name] || '';
    },
    [touched, errors],
  );

  const handleSubmit = useCallback(
    async (event) => {
      if (event && typeof event.preventDefault === 'function') {
        event.preventDefault();
      }

      const nextErrors = validate(values);
      const visibleErrors = Object.fromEntries(
        Object.entries(nextErrors).filter(([, message]) => message),
      );

      setErrors(visibleErrors);
      setTouched(Object.fromEntries(Object.keys(values).map((key) => [key, true])));
      setFormError('');

      if (Object.keys(visibleErrors).length > 0) {
        focusFirstInvalidField();
        return;
      }

      if (!onSubmit) return;

      setSubmitting(true);

      try {
        await onSubmit(values);
      } catch (error) {
        const serverFields =
          error && error.fields ? Object.keys(error.fields) : [];

        if (serverFields.length > 0) {
          setErrors((previous) => ({ ...previous, ...error.fields }));
          setFormError('');
        } else {
          setFormError(error?.message || 'Something went wrong. Please try again.');
        }

        focusFirstInvalidField();
      } finally {
        setSubmitting(false);
      }
    },
    [validate, values, onSubmit],
  );

  const reset = useCallback((next = initialValues) => {
    setValues(next);
    setTouched({});
    setErrors({});
    setFormError('');
  }, [initialValues]);

  return {
    values,
    setValue,
    setValues,
    touched,
    errors,
    fieldError,
    formError,
    setFormError,
    submitting,
    handleChange,
    handleBlur,
    handleSubmit,
    reset,
  };
}
