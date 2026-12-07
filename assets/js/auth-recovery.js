(() => {
  const forgotForm = document.getElementById('forgot-form');
  const resetForm = document.getElementById('reset-form');
  const alertBox = document.getElementById('recovery-alert');
  const alertText = document.getElementById('recovery-alert-text');
  const submitBtn = document.getElementById('recovery-submit-btn');
  const submitText = document.getElementById('recovery-submit-text');

  function showAlert(kind, msg) {
    if (!alertBox || !alertText) return;
    alertBox.hidden = !msg;
    alertBox.className = `auth-alert ${kind === 'success' ? 'is-success' : 'is-error'}`;
    alertText.textContent = msg || '';
  }

  function setFieldError(form, name, msg) {
    const input = form?.elements?.[name];
    const wrap = input?.closest?.('.auth-field');
    const errEl = wrap?.querySelector('.auth-field-err');
    if (wrap) wrap.classList.toggle('has-error', Boolean(msg));
    if (errEl) errEl.textContent = msg || '';
  }

  function clearErrors(form) {
    showAlert('', '');
    form?.querySelectorAll('.auth-field').forEach(f => f.classList.remove('has-error'));
    form?.querySelectorAll('.auth-field-err').forEach(e => {
      e.textContent = '';
    });
  }

  function setLoading(loading, defaultLabel, loadingLabel) {
    if (!submitBtn) return;
    submitBtn.disabled = loading;
    submitBtn.classList.toggle('is-loading', loading);
    if (submitText) {
      submitText.textContent = loading ? loadingLabel : defaultLabel;
    }
  }

  // Password visibility toggles
  const eyeOpenSvg =
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
  const eyeOffSvg =
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';

  document.querySelectorAll('[data-toggle-password]').forEach(btn => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.dataset.togglePassword);
      if (!input) return;
      const isHidden = input.type === 'password';
      input.type = isHidden ? 'text' : 'password';
      btn.setAttribute('aria-pressed', String(isHidden));
      btn.setAttribute('aria-label', isHidden ? 'Hide password' : 'Show password');
      btn.innerHTML = isHidden ? eyeOffSvg : eyeOpenSvg;
    });
  });

  // Forgot Password flow
  if (forgotForm) {
    const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    forgotForm.elements.email?.addEventListener('input', () => setFieldError(forgotForm, 'email', ''));

    forgotForm.addEventListener('submit', async e => {
      e.preventDefault();
      clearErrors(forgotForm);
      const email = String(forgotForm.elements.email?.value || '').trim();
      if (!emailRe.test(email)) {
        setFieldError(forgotForm, 'email', 'Please enter a valid email address.');
        showAlert('error', 'Please enter a valid email address.');
        return;
      }

      setLoading(true, 'Send Reset Link →', 'Sending Reset Link…');
      try {
        const res = await fetch('/api/auth/forgot-password', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'DVTCH-Web'
          },
          body: JSON.stringify({ email })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (data.fieldErrors?.email) setFieldError(forgotForm, 'email', data.fieldErrors.email);
          throw new Error(data.message || 'Unable to process reset request.');
        }
        showAlert('success', data.message || 'If an account exists for that email address, password reset instructions have been sent.');
        forgotForm.reset();
      } catch (err) {
        showAlert('error', err.message || 'Unable to send reset link right now.');
      } finally {
        setLoading(false, 'Send Reset Link →', 'Sending Reset Link…');
      }
    });
  }

  // Reset Password flow
  if (resetForm) {
    const token = new URLSearchParams(window.location.search).get('token') || '';
    const invalidBox = document.getElementById('reset-invalid-box');
    const successActions = document.getElementById('reset-success-actions');
    const pwdInput = document.getElementById('newPassword');
    const ruleLength = document.querySelector('[data-pwd-rule="length"]');
    const ruleLetter = document.querySelector('[data-pwd-rule="letter"]');
    const ruleNumber = document.querySelector('[data-pwd-rule="number"]');

    pwdInput?.addEventListener('input', () => {
      const val = String(pwdInput.value || '');
      ruleLength?.classList.toggle('is-met', val.length >= 8);
      ruleLetter?.classList.toggle('is-met', /[a-zA-Z]/.test(val));
      ruleNumber?.classList.toggle('is-met', /\d/.test(val));
    });

    resetForm.querySelectorAll('input').forEach(inp => {
      inp.addEventListener('input', () => {
        if (inp.name) setFieldError(resetForm, inp.name, '');
      });
    });

    async function validateInitialToken() {
      if (!token) {
        resetForm.hidden = true;
        if (invalidBox) invalidBox.hidden = false;
        showAlert('error', 'Missing password reset token. Please request a fresh reset link.');
        return;
      }

      try {
        const res = await fetch(`/api/auth/reset-password/validate?token=${encodeURIComponent(token)}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.valid) {
          resetForm.hidden = true;
          if (invalidBox) invalidBox.hidden = false;
          showAlert('error', 'This password reset link is invalid or has expired. Please request a new one.');
          return;
        }
        resetForm.hidden = false;
        if (invalidBox) invalidBox.hidden = true;
      } catch {
        resetForm.hidden = false;
      }
    }

    resetForm.addEventListener('submit', async e => {
      e.preventDefault();
      clearErrors(resetForm);
      const newPassword = String(resetForm.elements.newPassword?.value || '');
      const confirmPassword = String(resetForm.elements.confirmPassword?.value || '');
      let ok = true;

      if (newPassword.length < 8 || !/[a-zA-Z]/.test(newPassword) || !/\d/.test(newPassword)) {
        setFieldError(resetForm, 'newPassword', 'Password must be 8+ characters with at least one letter and one number.');
        ok = false;
      }
      if (confirmPassword !== newPassword) {
        setFieldError(resetForm, 'confirmPassword', 'Passwords do not match.');
        ok = false;
      }
      if (!ok) {
        showAlert('error', 'Please review the password fields below.');
        return;
      }

      setLoading(true, 'Update Password →', 'Updating Password…');
      try {
        const res = await fetch('/api/auth/reset-password', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'DVTCH-Web'
          },
          body: JSON.stringify({ token, newPassword, confirmPassword })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (data.fieldErrors) {
            Object.entries(data.fieldErrors).forEach(([field, msg]) => setFieldError(resetForm, field, msg));
          }
          if (!data.fieldErrors) {
            resetForm.hidden = true;
            if (invalidBox) invalidBox.hidden = false;
          }
          throw new Error(data.message || 'Unable to reset password.');
        }

        resetForm.hidden = true;
        if (successActions) successActions.hidden = false;
        showAlert('success', data.message || 'Your password has been updated. Please sign in with your new password.');
      } catch (err) {
        showAlert('error', err.message || 'Unable to update password right now.');
      } finally {
        setLoading(false, 'Update Password →', 'Updating Password…');
      }
    });

    validateInitialToken();
  }
})();
