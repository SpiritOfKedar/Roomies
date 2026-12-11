import rateLimit from 'express-rate-limit';

/**
 * Strict authentication limiter
 * Prevents brute-force attacks on login and register routes.
 * Limit: 5 requests per 15 minutes.
 */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: parseInt(process.env.AUTH_RATE_LIMIT || '50', 10), // Limit each IP to 50 requests per `window`
  message: 'Too many authentication attempts from this IP, please try again after 15 minutes',
  standardHeaders: true, // Return rate limit info in the `RateLimit-*` headers
  legacyHeaders: false, // Disable the `X-RateLimit-*` headers
});

/**
 * Email availability limiter — the live "is this email taken?" check on sign-up.
 * The client debounces, caches answers and checks only complete-looking addresses,
 * so one person signing up sends a handful of requests. This caps how fast anyone can
 * probe which emails have accounts (register's 409 already reveals it, more slowly).
 * When it trips, the form simply stops showing the hint; register still enforces it.
 */
export const emailCheckLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: parseInt(process.env.EMAIL_CHECK_RATE_LIMIT || '60', 10),
  message: 'Too many email checks from this IP, please try again after 15 minutes',
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * General API Limiter
 * Standard rate limiting applied across all standard API endpoints.
 * Limit: 100 requests per 15 minutes.
 */
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 500,
  message: 'Too many requests generated from this IP, please try again after 15 minutes',
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Recovery limiter — stricter limits on password recovery endpoints.
 */
export const recoveryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Too many recovery attempts from this IP, please try again after 15 minutes',
  standardHeaders: true,
  legacyHeaders: false,
});
