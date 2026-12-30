/** These destinations retain their own server-side session and recipient authorization. */
export function isCoordinationReturnPath(path: string) {
  return path === "/chambers/komaas" ||
    path === "/orientation/komaas" ||
    /^\/french-ward\/loe-intake\/LOE-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(path);
}
