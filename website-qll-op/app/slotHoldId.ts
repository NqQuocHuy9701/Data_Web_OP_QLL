export const slotHoldIdDraft = /^(?:[DKV]|(?:(?:DH|KH|VH)?[0-9]{0,8}))$/;

export function parseSlotHoldId(value: string) {
  const normalized = value.trim().toUpperCase();
  return /^(?:DH|KH|VH)?[0-9]{1,8}$/.test(normalized) ? normalized : null;
}
