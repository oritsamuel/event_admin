export const PUBLIC_QR_DECRYPTION_PASSWORD =
  process.env.NEXT_PUBLIC_QR_DECRYPTION_PASSWORD || 'MAKV2SPBNI992121';

export async function decryptQr(cipherText: string, password: string): Promise<string> {
  const parts = cipherText.trim().split(',');
  const payload = parts.length > 1 ? parts[parts.length - 1] : parts[0];
  const binary = atob(payload);
  const data = Uint8Array.from(binary, (character) => character.charCodeAt(0));

  if (data.length < 28) {
    throw new Error('Invalid QR ciphertext');
  }

  const keyBytes = new TextEncoder().encode(password);
  if (keyBytes.length !== 16) {
    throw new Error('Invalid QR decryption key');
  }

  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['decrypt']);
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: data.slice(0, 12), tagLength: 128 },
    key,
    data.slice(12),
  );

  return new TextDecoder().decode(plaintext);
}

export async function decryptQrFields(cipherText: string, password: string): Promise<{
  voucherId: string;
  companyId: string;
  branchId: string;
}> {
  const fields = (await decryptQr(cipherText, password))
    .trim()
    .split(',')
    .map((field) => field.trim());
  const [prefix, voucherId, companyId, branchId] = fields;

  if (
    fields.length !== 4
    || !prefix
    || !voucherId
    || /[\u0000-\u001F,]/.test(voucherId)
    || !/^\d+$/.test(companyId || '')
    || !/^\d+$/.test(branchId || '')
    || Number(companyId) <= 0
    || Number(branchId) <= 0
  ) {
    throw new Error('The decrypted QR data has an invalid format');
  }

  return { voucherId, companyId, branchId };
}
