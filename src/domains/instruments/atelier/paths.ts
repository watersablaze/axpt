export const atelierRegister = "/admin/instruments/atelier";
export const atelierRecipientPattern = /^\/instruments\/review\/[a-z0-9]{20,32}\/[1-9][0-9]{0,8}$/;
export const atelierRecipient = (id: string, number: number) => `/instruments/review/${id}/${number}`;
export const atelierLogin = (id: string, number: number) => "/login?next=" + encodeURIComponent(atelierRecipient(id, number));
