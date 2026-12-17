export const atelierRegister = "/admin/instruments/atelier";
export const atelierRecipientPattern = /^\/instruments\/review\/[a-z0-9]{20,32}\/[1-9][0-9]{0,8}$/;
export const atelierRecipient = (id: string, number: number) => `/instruments/review/${id}/${number}`;
export const atelierLogin = (id: string, number: number) => "/login?next=" + encodeURIComponent(atelierRecipient(id, number));

export function atelierEditionNumber(value?: string) {
  if (value === undefined) return 1;
  if (!/^[1-9][0-9]{0,8}$/.test(value)) return null;
  return Number(value);
}

export function atelierWorkspace(id: string, number: number, suffix = "", status?: string) {
  const query = new URLSearchParams({ edition: String(number) });
  if (status) query.set("status", status);
  return atelierRegister + "/" + id + suffix + "?" + query;
}

export const atelierPresentationPreview = (id: string, number: number) => `/instruments/preview/${id}/${number}`;

export const preliminaryReviewPattern = /^\/instruments\/preliminary-review\/[a-z0-9]{20,32}$/;
export const preliminaryReviewPath = (grantId: string) => "/instruments/preliminary-review/" + grantId;
