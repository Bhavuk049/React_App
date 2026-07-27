import rateLimit from "express-rate-limit";

const WINDOW_MS = 15 * 60 * 1000;

export const otpRequestLimiter = rateLimit({
  windowMs: WINDOW_MS,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `${req.ip}:${req.body?.email ?? ""}`,
  message: { error: "Too many code requests. Please try again later." },
});

export const otpVerifyLimiter = rateLimit({
  windowMs: WINDOW_MS,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `${req.ip}:${req.body?.email ?? ""}`,
  message: { error: "Too many attempts. Please request a new code." },
});

export const adminLoginLimiter = rateLimit({
  windowMs: WINDOW_MS,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `${req.ip}:${req.body?.email ?? ""}`,
  message: { error: "Too many login attempts. Please try again later." },
});
