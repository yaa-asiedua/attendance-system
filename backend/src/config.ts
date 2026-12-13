import 'dotenv/config';

const num = (v: string | undefined, fallback: number) => (v && !Number.isNaN(Number(v)) ? Number(v) : fallback);
const isProduction = process.env.NODE_ENV === 'production';

export const config = {
  isProduction,
  port: num(process.env.PORT, 4000),
  /** Set to the number of proxies in front of the app (e.g. 1 behind the bank's load balancer) so the real client IP is used. */
  trustProxy: num(process.env.TRUST_PROXY, 0),

  cookieName: 'uams_session',

  /** How long a login pass lasts. Staff only need a few minutes to clock in or out. */
  session: {
    staff: { absoluteMinutes: num(process.env.STAFF_SESSION_MINUTES, 15), idleMinutes: num(process.env.STAFF_SESSION_MINUTES, 15) },
    manager: { absoluteMinutes: num(process.env.MANAGER_SESSION_HOURS, 12) * 60, idleMinutes: num(process.env.MANAGER_IDLE_MINUTES, 30) },
  },

  /** Wrong-PIN protection. */
  maxPinAttempts: num(process.env.MAX_PIN_ATTEMPTS, 5),
  lockMinutes: num(process.env.LOCK_MINUTES, 15),

  /** Login attempts allowed from one network address per 15 minutes. Generous because the whole office shares one Wi-Fi address. */
  loginRateLimitPer15Min: num(process.env.LOGIN_RATE_LIMIT, 200),
};
