export type TenantAssignment = {
  companyId: string;
  branchId: string;
};

export function decodeTenantAssignment(value: unknown): TenantAssignment | null {
  if (typeof value !== 'string' || value.length > 1024) return null;

  const encoded = value.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  if (!/^[A-Za-z0-9+/]+$/.test(encoded) || encoded.length % 4 === 1) return null;

  try {
    const json = Buffer.from(encoded, 'base64').toString('utf8');
    if (Buffer.from(json, 'utf8').toString('base64').replace(/=+$/, '') !== encoded) return null;

    const data: unknown = JSON.parse(json);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;

    const record = data as Record<string, unknown>;
    const companyId = record.companyId;
    const branchId = record.branchId;
    const isValidId = (id: unknown) =>
      (typeof id === 'string' || typeof id === 'number')
      && /^[A-Za-z0-9_-]{1,64}$/.test(String(id).trim());

    if (!isValidId(companyId) || !isValidId(branchId)) return null;
    return { companyId: String(companyId).trim(), branchId: String(branchId).trim() };
  } catch {
    return null;
  }
}