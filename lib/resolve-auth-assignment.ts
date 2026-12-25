import { extractAssignment } from './auth-assignment';

type Merchant = Record<string, unknown>;

type ResolvedAssignment = {
  companyId?: string;
  companyName?: string;
  merchantId?: string;
  branchId?: string;
  branchCode?: string;
};

function scalar(record: Merchant, keys: string[]) {
  for (const [key, value] of Object.entries(record)) {
    if (keys.some((wanted) => wanted.toLowerCase() === key.toLowerCase()) && value !== null && value !== undefined) {
      return String(value);
    }
  }
  return undefined;
}

function getPayloadArray(payload: unknown): Merchant[] {
  if (Array.isArray(payload)) return payload as Merchant[];
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    const dataKey = Object.keys(record).find((key) => key.toLowerCase() === 'data');
    if (dataKey && Array.isArray(record[dataKey])) return record[dataKey] as Merchant[];
  }
  return [];
}

export async function resolveBranchCode(companyId: string, branchId: string) {
  if (!process.env.HULUBEJE_API_BASE_URL) return undefined;

  const apiKey = process.env.HULUBEJE_API_KEY;
  if (!apiKey) return undefined;

  try {
    const response = await fetch(
      `${process.env.HULUBEJE_API_BASE_URL}/api/auth/merchants/${encodeURIComponent(companyId)}/branches`,
      {
        headers: { 'x-api-key': apiKey, Accept: 'application/json' },
        cache: 'no-store',
      }
    );
    if (!response.ok) return undefined;

    const branches = getPayloadArray(await response.json());
    const branch = branches.find((item) => {
      const internalId = scalar(item, ['id', 'branchId', 'branchInternalId']);
      const code = scalar(item, ['code', 'branchCode', 'branchNumber']);
      return internalId === branchId || code === branchId;
    });

    return branch ? scalar(branch, ['code', 'branchCode', 'branchNumber']) : undefined;
  } catch {
    return undefined;
  }
}

export async function resolveAuthAssignment(loginPayload: unknown): Promise<ResolvedAssignment> {
  const assignment: ResolvedAssignment = extractAssignment(loginPayload);
  if (!process.env.HULUBEJE_API_BASE_URL) return assignment;
  const apiKey = process.env.HULUBEJE_API_KEY;
  if (!apiKey) return assignment;

  const headers = { 'x-api-key': apiKey, Accept: 'application/json' };
  let merchants: Merchant[] = [];

  try {
    const response = await fetch(`${process.env.HULUBEJE_API_BASE_URL}/api/auth/merchants`, {
      headers,
      cache: 'no-store',
    });
    if (response.ok) {
      merchants = getPayloadArray(await response.json());
    }
  } catch {
    return assignment;
  }

  const companyIdentifiers = [assignment.merchantId, assignment.companyId]
    .filter((value): value is string => Boolean(value));
  const merchant = merchants.find((item) => {
    const internalId = scalar(item, ['id', 'merchantId', 'companyInternalId']);
    const code = scalar(item, ['code', 'companyCode', 'companyId']);
    return companyIdentifiers.some((identifier) => internalId === identifier || code === identifier);
  });

  if (merchant) {
    assignment.merchantId = scalar(merchant, ['id', 'merchantId']) ?? assignment.merchantId;
    assignment.companyId = scalar(merchant, ['code', 'companyCode', 'companyId'])
      || scalar(merchant, ['id']);
    assignment.companyName = scalar(merchant, ['name', 'companyName', 'merchantName', 'displayName']);
  } else if (!assignment.companyId && assignment.merchantId) {
    assignment.companyId = assignment.merchantId;
  }

  const merchantIdForBranches = assignment.companyId || assignment.merchantId;
  if (!merchantIdForBranches) return assignment;

  try {
    const response = await fetch(
      `${process.env.HULUBEJE_API_BASE_URL}/api/auth/merchants/${encodeURIComponent(merchantIdForBranches)}/branches`,
      { headers, cache: 'no-store' }
    );
    if (!response.ok) return assignment;

    const branches = getPayloadArray(await response.json());
    const branch = branches.find((item) => {
      const internalId = scalar(item, ['id', 'branchId', 'branchInternalId']);
      const code = scalar(item, ['code', 'branchCode', 'branchNumber']);
      return (!!assignment.branchId && (internalId === assignment.branchId || code === assignment.branchId))
        || (!!assignment.branchCode && (code === assignment.branchCode || internalId === assignment.branchCode));
    });

    if (branch) {
      assignment.branchId = scalar(branch, ['id', 'branchInternalId']) ?? assignment.branchId;
      assignment.branchCode = scalar(branch, ['code', 'branchCode', 'branchNumber']);
    }
  } catch {
    return assignment;
  }

  return assignment;
}
