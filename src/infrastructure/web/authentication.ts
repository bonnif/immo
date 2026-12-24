import { createHash, timingSafeEqual } from 'node:crypto';
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { deleteCookie, getSignedCookie, setSignedCookie } from 'hono/cookie';
import type { LoginThrottle } from '../../application/ports.ts';

const COOKIE = 'session';
const SESSION_SECONDS = 365 * 24 * 60 * 60;

export interface AuthenticationOptions {
  readonly password: string;
  readonly sessionSecret: string;
  readonly throttle: LoginThrottle;
}

/** Changing the password changes the signing key, which signs out every device. */
const signingKey = ({ password, sessionSecret }: AuthenticationOptions) => `${sessionSecret}:${password}`;

export function requireSession(options: AuthenticationOptions): MiddlewareHandler {
  return async (context, next) => {
    const expiry = await getSignedCookie(context, signingKey(options), COOKIE);
    if (!expiry || Number(expiry) <= Date.now()) return context.json({ error: 'Connexion requise' }, 401);
    await next();
  };
}

export function sessionRoutes(options: AuthenticationOptions): Hono {
  return new Hono()
    .post('/', async (context) => {
      const address = clientAddress(context);
      if (await options.throttle.isBlocked(address, new Date())) {
        return context.json({ error: 'Trop d’essais. Réessaie dans 15 minutes.' }, 429);
      }
      const { password } = await context.req.parseBody();
      if (typeof password !== 'string' || !isSame(password, options.password)) {
        await options.throttle.recordFailure(address, new Date());
        return context.json({ error: 'Mot de passe incorrect.' }, 401);
      }
      const expiry = String(Date.now() + SESSION_SECONDS * 1_000);
      await setSignedCookie(context, COOKIE, expiry, signingKey(options), {
        httpOnly: true,
        maxAge: SESSION_SECONDS,
        path: '/',
        sameSite: 'Lax',
        secure: isHttps(context),
      });
      return context.json({ isSignedIn: true });
    })
    .delete('/', (context) => {
      deleteCookie(context, COOKIE, { path: '/', secure: isHttps(context) });
      return context.json({ isSignedIn: false });
    });
}

function isHttps(context: Context): boolean {
  return (context.req.header('x-forwarded-proto') ?? new URL(context.req.url).protocol).startsWith('https');
}

/** Vercel sets this header itself, so a visitor cannot forge it. */
function clientAddress(context: Context): string {
  return context.req.header('x-real-ip') ?? 'local';
}

/** Constant-time comparison: hashing first gives both sides the same length. */
function isSame(a: string, b: string): boolean {
  const digest = (text: string) => createHash('sha256').update(text).digest();
  return timingSafeEqual(digest(a), digest(b));
}
