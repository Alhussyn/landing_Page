const express = require('express');
const { AuthServiceError, registerCustomer, loginUser } = require('../services/auth-service');
const { AuthTokenError, rotateRefreshToken, revokeRefreshToken } = require('../services/token-service');
const {
  requestPasswordReset,
  inspectResetToken,
  resetPasswordWithToken
} = require('../services/password-reset-service');
const { parseCookies, createRateLimiter } = require('../middleware/auth-middleware');

/**
 * Attaches the HttpOnly refresh cookie using request protocol awareness for Secure flag.
 */
function setRefreshCookie(res, req, authConfig, rawToken, maxAgeMs) {
  const isSecure =
    authConfig.isProduction ||
    Boolean(req.secure) ||
    String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https';

  res.cookie(authConfig.refreshCookieName, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecure,
    path: authConfig.refreshCookiePath,
    maxAge: maxAgeMs
  });
  res.cookie('dvtch_session', '1', {
    httpOnly: false,
    sameSite: 'lax',
    secure: isSecure,
    path: '/',
    maxAge: maxAgeMs
  });
}

function clearRefreshCookie(res, req, authConfig) {
  const isSecure =
    authConfig.isProduction ||
    Boolean(req.secure) ||
    String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https';

  res.clearCookie(authConfig.refreshCookieName, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecure,
    path: authConfig.refreshCookiePath
  });
  res.clearCookie('dvtch_session', {
    httpOnly: false,
    sameSite: 'lax',
    secure: isSecure,
    path: '/'
  });
}

function createAuthRouter({ db, authConfig, middleware, mailService, appBaseUrl = '' }) {
  const router = express.Router();
  const authLimiter = createRateLimiter({ windowMs: 60_000, max: 30, keyPrefix: 'auth' });
  const resetLimiter = createRateLimiter({ windowMs: 60_000, max: 10, keyPrefix: 'reset' });

  router.post('/register', authLimiter, async (req, res) => {
    try {
      const result = await registerCustomer(db, authConfig, req.body, {
        userAgent: req.headers['user-agent'],
        ipAddress: req.ip
      });
      setRefreshCookie(res, req, authConfig, result.refresh.rawToken, result.refresh.maxAgeMs);
      res.status(201).json({
        user: result.user,
        accessToken: result.accessToken,
        expiresIn: result.expiresIn
      });
    } catch (error) {
      if (error instanceof AuthServiceError) {
        return res.status(error.status).json({
          message: error.message,
          fieldErrors: error.fieldErrors || undefined
        });
      }
      console.error('Register error:', error);
      res.status(500).json({ message: 'Unable to create your account right now.' });
    }
  });

  router.post('/login', authLimiter, async (req, res) => {
    try {
      const result = await loginUser(db, authConfig, req.body, {
        userAgent: req.headers['user-agent'],
        ipAddress: req.ip
      });
      setRefreshCookie(res, req, authConfig, result.refresh.rawToken, result.refresh.maxAgeMs);
      res.json({
        user: result.user,
        accessToken: result.accessToken,
        expiresIn: result.expiresIn
      });
    } catch (error) {
      if (error instanceof AuthServiceError) {
        return res.status(error.status).json({
          message: error.message,
          fieldErrors: error.fieldErrors || undefined
        });
      }
      console.error('Login error:', error);
      res.status(500).json({ message: 'Unable to sign in right now.' });
    }
  });

  router.post('/refresh', authLimiter, middleware.requireCsrf, (req, res) => {
    try {
      const cookies = parseCookies(req.headers.cookie);
      const rawToken = cookies[authConfig.refreshCookieName];
      const rotated = rotateRefreshToken(db, rawToken, authConfig, {
        userAgent: req.headers['user-agent'],
        ipAddress: req.ip
      });
      setRefreshCookie(res, req, authConfig, rotated.refresh.rawToken, rotated.refresh.maxAgeMs);
      res.json({
        user: rotated.user,
        accessToken: rotated.accessToken,
        expiresIn: rotated.expiresIn
      });
    } catch (error) {
      clearRefreshCookie(res, req, authConfig);
      if (error instanceof AuthTokenError) {
        return res.status(error.status).json({ message: error.message, code: error.code });
      }
      console.error('Refresh error:', error);
      res.status(500).json({ message: 'Unable to refresh session.' });
    }
  });

  router.post('/logout', middleware.requireCsrf, (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const rawToken = cookies[authConfig.refreshCookieName];
    if (rawToken) {
      revokeRefreshToken(db, rawToken);
    }
    clearRefreshCookie(res, req, authConfig);
    res.json({ ok: true });
  });

  router.get('/me', middleware.requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  router.post('/forgot-password', resetLimiter, async (req, res) => {
    try {
      const resolvedBaseUrl =
        authConfig.isProduction && appBaseUrl
          ? appBaseUrl
          : appBaseUrl || `${req.protocol}://${req.get('host')}`;

      const result = await requestPasswordReset(db, mailService, {
        email: req.body?.email,
        appBaseUrl: resolvedBaseUrl,
        ipAddress: req.ip
      });
      res.json(result);
    } catch (error) {
      if (error instanceof AuthServiceError) {
        return res.status(error.status).json({
          message: error.message,
          fieldErrors: error.fieldErrors || undefined
        });
      }
      console.error('Forgot password error:', error);
      res.status(500).json({ message: 'Unable to process password reset request right now.' });
    }
  });

  router.get('/reset-password/validate', resetLimiter, (req, res) => {
    const check = inspectResetToken(db, req.query?.token);
    if (!check.valid) {
      return res.status(400).json({ valid: false, reason: check.reason });
    }
    res.json({ valid: true });
  });

  router.post('/reset-password', resetLimiter, async (req, res) => {
    try {
      const result = await resetPasswordWithToken(db, {
        token: req.body?.token,
        newPassword: req.body?.newPassword,
        confirmPassword: req.body?.confirmPassword
      });
      clearRefreshCookie(res, req, authConfig);
      res.json(result);
    } catch (error) {
      if (error instanceof AuthServiceError) {
        return res.status(error.status).json({
          message: error.message,
          fieldErrors: error.fieldErrors || undefined
        });
      }
      console.error('Reset password error:', error);
      res.status(500).json({ message: 'Unable to reset password right now.' });
    }
  });

  return router;
}

module.exports = {
  createAuthRouter
};
