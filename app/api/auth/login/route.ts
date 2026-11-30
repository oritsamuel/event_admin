import { NextResponse } from 'next/server';
import { COOKIE_NAME, encodeSession } from '../../../../lib/auth-session';
import { extractPermissions, extractToken, extractUserId } from '../../../../lib/auth-assignment';
import { resolveAuthAssignment } from '../../../../lib/resolve-auth-assignment';

const API_URL = 'https://v7-hulubeje.cnetcommerce.com/api/auth/login';
const API_KEY = process.env.HULUBEJE_API_KEY;

type LoginResponse = {
  isSuccessful?: boolean;
  success?: boolean;
  data?: unknown;
  token?: string;
  accessToken?: string;
  access_token?: string;
  errorMessages?: string[] | null;
  message?: string;
  error?: string;
  [key: string]: unknown;
};

function publicProfile(record: Record<string, unknown>) {
  const scalar = (keys: string[]) => {
    for (const [key, value] of Object.entries(record)) {
      if (keys.some((wanted) => wanted.toLowerCase() === key.toLowerCase())) {
        if (typeof value === 'string' || typeof value === 'number') return String(value);
      }
    }
    return undefined;
  };

  return {
    firstName: scalar(['firstName', 'givenName']),
    middleName: scalar(['middleName']),
    lastName: scalar(['lastName', 'surname', 'familyName']),
    fullName: scalar(['fullName', 'name', 'userName', 'username']),
  };
}

function getErrorMessage(payload: LoginResponse, fallback: string) {
  if (Array.isArray(payload.errorMessages) && payload.errorMessages.length > 0) {
    return payload.errorMessages.join(' ');
  }

  return payload.message ?? payload.error ?? fallback;
}

function decodeTenantAssignment(value: unknown) {
  if (value === undefined) return null;
  if (typeof value !== 'string' || value.length > 1024) return undefined;

  const encoded = value.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  if (!/^[A-Za-z0-9+/]+$/.test(encoded) || encoded.length % 4 === 1) return undefined;

  try {
    const json = Buffer.from(encoded, 'base64').toString('utf8');
    if (Buffer.from(json, 'utf8').toString('base64').replace(/=+$/, '') !== encoded) return undefined;
    const data: unknown = JSON.parse(json);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return undefined;

    const record = data as Record<string, unknown>;
    const companyId = record.companyId;
    const branchId = record.branchId;
    const isValidId = (id: unknown) =>
      (typeof id === 'string' || typeof id === 'number')
      && /^[A-Za-z0-9_-]{1,64}$/.test(String(id).trim());

    if (!isValidId(companyId) || !isValidId(branchId)) return undefined;
    return { companyId: String(companyId).trim(), branchId: String(branchId).trim() };
  } catch {
    return undefined;
  }
}

export async function POST(request: Request) {
  let credentials: {
    phoneNumber?: unknown;
    password?: unknown;
    data?: unknown;
  };

  try {
    credentials = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid login request.' }, { status: 400 });
  }

  const linkAssignment = decodeTenantAssignment(credentials.data);
  if (linkAssignment === undefined) {
    return NextResponse.json(
      { success: false, error: 'The company link is invalid. Open the link provided by your administrator.' },
      { status: 400 }
    );
  }

  if (
    typeof credentials.phoneNumber !== 'string' ||
    !credentials.phoneNumber.trim() ||
    typeof credentials.password !== 'string' ||
    !credentials.password
  ) {
    return NextResponse.json(
      { success: false, error: 'Enter your phone number and password.' },
      { status: 400 }
    );
  }

  if (!API_KEY) {
    return NextResponse.json(
      { success: false, error: 'HULUBEJE_API_KEY is not configured.' },
      { status: 500 }
    );
  }

  try {
    const upstreamResponse = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'x-api-key': API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        code: credentials.phoneNumber.trim(),
        password: credentials.password,
        isChangePassword: false,
        deviceId: '',
      }),
      cache: 'no-store',
    });
    const responseText = await upstreamResponse.text();
    let payload: LoginResponse = {};

    try {
      payload = responseText ? JSON.parse(responseText) as LoginResponse : {};
    } catch {
      payload = { message: responseText };
    }

    if (!upstreamResponse.ok || payload.isSuccessful === false || payload.success === false) {
      return NextResponse.json(
        {
          success: false,
          error: getErrorMessage(payload, 'Unable to sign in. Check your phone number and password.'),
        },
        { status: upstreamResponse.ok ? 401 : upstreamResponse.status }
      );
    }

    const data = payload.data && typeof payload.data === 'object'
      ? payload.data as Record<string, unknown>
      : payload;
    const resolvedAssignment = await resolveAuthAssignment(payload);
    const assignment = {
      ...resolvedAssignment,
      companyId: linkAssignment?.companyId || resolvedAssignment.companyId,
      companyName: linkAssignment ? undefined : resolvedAssignment.companyName,
      merchantId: linkAssignment ? undefined : resolvedAssignment.merchantId,
      branchId: linkAssignment?.branchId || resolvedAssignment.branchId,
      branchCode: linkAssignment?.branchId || resolvedAssignment.branchCode,
    };

    const context = {
      user: publicProfile(data),
      userId: extractUserId(payload),
      token: extractToken(payload),
      permissions: extractPermissions(payload),
      ...assignment,
    };

    const response = NextResponse.json({
      success: true,
    });
    response.cookies.set(COOKIE_NAME, encodeSession(context), {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 8,
    });

    return response;
  } catch (error) {
    console.error('Hulubeje login request failed:', error);
    return NextResponse.json(
      { success: false, error: 'Unable to reach the login service. Please try again.' },
      { status: 502 }
    );
  }
}