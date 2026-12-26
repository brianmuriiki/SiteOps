/**
 * fetch() for authenticated API calls made by the UI. When the session has expired it
 * goes to the login page; the returned promise then never settles, so callers don't
 * render the error response as if it were (empty) data while the page unloads.
 *
 * Use plain fetch() where the user would lose typed text, and show the error instead.
 */
export async function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(input, init);
  if (res.status === 401) {
    window.location.assign("/login?expired=1");
    return new Promise<Response>(() => {});
  }
  return res;
}
