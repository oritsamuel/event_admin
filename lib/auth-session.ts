import { createHmac, timingSafeEqual } from 'crypto';

export type AuthContext = {
  user: Record<string, unknown>;
  userId?: string;
  token?: string;
  companyId?: string;
  companyName?: string;
  branchId?: string;
  branchCode?: string;
  merchantId?: string;
  permissions?: string[];
};

const COOKIE_NAME = 'hulubeje_session';

function getSigningSecret() {
  return process.env.AUTH_SECRET || process.env.HULUBEJE_API_KEY;
}

export function encodeSession(context: AuthContext) {
  const secret = getSigningSecret();
  if (!secret) throw new Error('Authentication signing configuration is missing.');

  const payload = Buffer.from(JSON.stringify(context)).toString('base64url');
  const signature = createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

export function decodeSession(value: string | undefined): AuthContext | null {
  const secret = getSigningSecret();
  if (!secret || !value) return null;

  const parts = value.split('.');
  if (parts.length !== 2) return null;

  const [payload, signature] = parts;
  const expected = createHmac('sha256', secret).update(payload).digest('base64url');
  const signatureBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (signatureBuffer.length !== expectedBuffer.length) return null;
  if (!timingSafeEqual(signatureBuffer, expectedBuffer)) return null;

  try {
    const context = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as AuthContext;
    return context && typeof context === 'object' ? context : null;
  } catch {
    return null;
  }
}

export { COOKIE_NAME };
