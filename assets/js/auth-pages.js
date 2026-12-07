(() => {
  const auth = window.DVTCHAuth;
  if (!auth) return;

  const form = document.getElementById('auth-form');
  if (!form) return;

  const mode = form.dataset.authMode === 'signup' ? 'signup' : 'signin';
  const submitBtn = document.getElementById('auth-submit-btn');
  const submitText = document.getElementById('auth-submit-text');
  const alertBox = document.getElementById('auth-alert');
  const alertText = document.getElementById('auth-alert-text');
  const params = new URLSearchParams(window.location.search);
  const nextUrl = auth.sanitizeNextUrl(params.get('next'));

  // Preserve ?next= when switching between Sign In and Create Account.
  document.querySelectorAll('[data-preserve-next]').forEach(link => {
    const baseHref = link.getAttribute('href') || '';
    if (params.get('next') && baseHref) {
      link.setAttribute('href', `${baseHref}?next=${encodeURIComponent(nextUrl)}`);
    }
  });

  // Redirect authenticated visitors seamlessly if they already hold a valid session.
  auth.ensureSession().then(user => {
    if (user) {
      window.location.replace(nextUrl);
    }
  });

  // Password visibility toggles
  const eyeOpenSvg =
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
  const eyeOffSvg =
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';

  document.querySelectorAll('[data-toggle-password]').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset.togglePassword;
      const input = document.getElementById(targetId);
      if (!input) return;
      const isHidden = input.type === 'password';
      input.type = isHidden ? 'text' : 'password';
      btn.setAttribute('aria-pressed', String(isHidden));
      btn.setAttribute('aria-label', isHidden ? 'Hide password' : 'Show password');
      btn.innerHTML = isHidden ? eyeOffSvg : eyeOpenSvg;
    });
  });

  function showAlert(kind, message) {
    if (!alertBox || !alertText) return;
    alertBox.hidden = !message;
    alertBox.className = `auth-alert ${kind === 'success' ? 'is-success' : 'is-error'}`;
    alertText.textContent = message || '';
  }

  function setFieldError(name, message) {
    const input = form.elements[name];
    const wrap = input?.closest?.('.auth-field');
    const errEl = wrap?.querySelector('.auth-field-err');
    if (wrap) wrap.classList.toggle('has-error', Boolean(message));
    if (errEl) errEl.textContent = message || '';
  }

  function clearAllErrors() {
    showAlert('', '');
    form.querySelectorAll('.auth-field').forEach(field => field.classList.remove('has-error'));
    form.querySelectorAll('.auth-field-err').forEach(err => {
      err.textContent = '';
    });
  }

  function setLoading(loading) {
    if (!submitBtn) return;
    submitBtn.disabled = loading;
    submitBtn.classList.toggle('is-loading', loading);
    if (submitText) {
      submitText.textContent = loading
        ? mode === 'signup'
          ? 'Creating Account…'
          : 'Signing In…'
        : mode === 'signup'
          ? 'Create Account →'
          : 'Sign In →';
    }
  }

  // Live password strength indicators on Create Account
  const passwordInput = document.getElementById('password');
  const ruleLength = document.querySelector('[data-pwd-rule="length"]');
  const ruleLetter = document.querySelector('[data-pwd-rule="letter"]');
  const ruleNumber = document.querySelector('[data-pwd-rule="number"]');

  function syncPasswordRules() {
    if (!passwordInput) return;
    const val = String(passwordInput.value || '');
    ruleLength?.classList.toggle('is-met', val.length >= 8);
    ruleLetter?.classList.toggle('is-met', /[a-zA-Z]/.test(val));
    ruleNumber?.classList.toggle('is-met', /\d/.test(val));
  }

  passwordInput?.addEventListener('input', syncPasswordRules);

  function validEgyptPhone(raw) {
    const text = String(raw || '').trim();
    if (!text) return true;
    const digits = text.replace(/[\s\-()]/g, '');
    return /^(\+?20)?0?1[0125]\d{8}$/.test(digits);
  }

  function validateClient() {
    let ok = true;
    const data = Object.fromEntries(new FormData(form));
    const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (mode === 'signin') {
      const checks = [
        ['email', v => (emailRe.test(String(v || '').trim()) ? '' : 'Please enter a valid email address.')],
        ['password', v => (String(v || '').length > 0 ? '' : 'Please enter your password.')]
      ];
      for (const [name, rule] of checks) {
        const msg = rule(data[name]);
        setFieldError(name, msg);
        if (msg) ok = false;
      }
      return ok;
    }

    const pwd = String(data.password || '');
    const checks = [
      ['firstName', v => (String(v || '').trim().length >= 2 ? '' : 'First name must be at least 2 characters.')],
      ['lastName', v => (String(v || '').trim().length >= 2 ? '' : 'Last name must be at least 2 characters.')],
      ['email', v => (emailRe.test(String(v || '').trim()) ? '' : 'Please enter a valid email address.')],
      ['phone', v => (validEgyptPhone(v) ? '' : 'Enter a valid Egyptian mobile (010/011/012/015) or leave blank.')],
      [
        'password',
        v => {
          const val = String(v || '');
          if (val.length < 8) return 'Password must be at least 8 characters long.';
          if (!/[a-zA-Z]/.test(val) || !/\d/.test(val)) return 'Include at least one letter and one number.';
          return '';
        }
      ],
      ['confirmPassword', v => (String(v || '') === pwd ? '' : 'Passwords do not match.')]
    ];

    for (const [name, rule] of checks) {
      const msg = rule(data[name]);
      setFieldError(name, msg);
      if (msg) ok = false;
    }
    return ok;
  }

  form.querySelectorAll('input').forEach(input => {
    input.addEventListener('input', () => {
      if (input.name) setFieldError(input.name, '');
    });
  });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    clearAllErrors();
    if (!validateClient()) {
      showAlert('error', 'Please review the highlighted fields below.');
      return;
    }

    const data = Object.fromEntries(new FormData(form));
    const rememberMe = Boolean(form.elements.rememberMe?.checked);

    setLoading(true);
    try {
      if (mode === 'signup') {
        await auth.register({
          firstName: data.firstName,
          lastName: data.lastName,
          email: data.email,
          phone: data.phone,
          password: data.password,
          confirmPassword: data.confirmPassword,
          rememberMe
        });
        showAlert('success', 'Account created. Redirecting to your account…');
      } else {
        await auth.login({
          email: data.email,
          password: data.password,
          rememberMe
        });
        showAlert('success', 'Signed in successfully. Redirecting…');
      }
      window.setTimeout(() => {
        window.location.assign(nextUrl);
      }, 320);
    } catch (error) {
      if (error.fieldErrors) {
        Object.entries(error.fieldErrors).forEach(([field, msg]) => setFieldError(field, msg));
      }
      showAlert('error', error.message || 'Authentication failed. Please try again.');
      setLoading(false);
    }
  });
})();
