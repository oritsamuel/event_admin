type UnknownRecord = Record<string, unknown>;

function findValues(value: unknown, wanted: string[], found: unknown[] = []) {
  if (!value || typeof value !== 'object') return found;
  if (Array.isArray(value)) {
    value.forEach((item) => findValues(item, wanted, found));
    return found;
  }

  for (const [key, entry] of Object.entries(value as UnknownRecord)) {
    if (wanted.some((name) => name.toLowerCase() === key.toLowerCase()) && entry !== null && entry !== undefined) {
      found.push(entry);
    }
    findValues(entry, wanted, found);
  }
  return found;
}

function firstScalar(values: unknown[]) {
  const value = values.find((entry) => typeof entry === 'string' || typeof entry === 'number');
  return value === undefined ? undefined : String(value);
}

export function extractAssignment(loginPayload: unknown) {
  const companyId = firstScalar(findValues(loginPayload, [
    'companyId', 'companyID', 'companyCode', 'companyNumber', 'merchantCompanyId',
  ]));
  const merchantId = firstScalar(findValues(loginPayload, [
    'merchantId', 'merchantID', 'consigneeMerchantId', 'assignedMerchantId', 'companyInternalId',
  ]));
  const branchId = firstScalar(findValues(loginPayload, [
    'branchInternalId', 'assignedBranchId', 'branchRecordId', 'consigneeUnitId',
  ]));
  const branchCode = firstScalar(findValues(loginPayload, [
    'branchCode', 'branchNumber', 'branchIdCode', 'consigneeUnitCode', 'branchId',
  ]));

  return { companyId, merchantId, branchId, branchCode };
}

export function extractUserId(payload: unknown) {
  for (const key of ['userId', 'memberId', 'customerId', 'staffId', 'id']) {
    const value = firstScalar(findValues(payload, [key]));
    if (value) return value;
  }
  return undefined;
}

export function extractToken(payload: unknown) {
  return firstScalar(findValues(payload, ['token', 'accessToken', 'access_token', 'authToken', 'jwt']));
}

export function extractPermissions(payload: unknown) {
  const values = findValues(payload, ['permissions', 'roles', 'authorities']);
  const permissions = values.flatMap((value) => {
    if (Array.isArray(value)) {
      return value.flatMap((entry) => {
        if (typeof entry === 'string') return [entry];
        if (entry && typeof entry === 'object') {
          const record = entry as UnknownRecord;
          const name = record.name ?? record.permission ?? record.role;
          return typeof name === 'string' ? [name] : [];
        }
        return [];
      });
    }
    if (typeof value === 'string') return [value];
    return [];
  });
  return [...new Set(permissions)];
}
