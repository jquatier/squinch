// Share links keep the source in the URL fragment — it never reaches a server.
// base64url: the standard alphabet's `+` and `/` are not fragment-safe, and the
// `=` padding is noise in a link people paste into chat.

/**
 * The chunking is not decoration. The original spread `String.fromCharCode(...bytes)`
 * over the whole array, which passes every byte as a separate argument — fine
 * for a toy diagram and a `RangeError: Maximum call stack size exceeded` for a
 * real one, at somewhere around 64k–125k bytes depending on the engine. Sharing
 * is exactly what you do with a diagram once it is big enough to be worth
 * showing someone.
 */
function toBinary(bytes: Uint8Array): string {
  let out = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK)
    out += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return out;
}

export function encodeShare(source: string): string {
  return btoa(toBinary(new TextEncoder().encode(source)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export function decodeShare(fragment: string): string | undefined {
  try {
    const b64 = fragment.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(b64);
    return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  } catch {
    return undefined;
  }
}

/** What a share link carries: the source, and the background it was shown on
 *  when one was picked. The fragment is a query string (`s=…&bg=…`) read with
 *  URLSearchParams, so a link from before backgrounds (`#s=…` alone) still
 *  opens, and a parameter added later cannot be mistaken for part of the
 *  source — base64url has no `&`. */
export interface ShareState {
  source?: string;
  background?: string;
  /** `#file=c4-model`: one of the playground's own examples, by the slug of
   *  its name. What a page of the site links with, since it is short and
   *  cannot drift from the example the way a pasted `s=` would. */
  file?: string;
}

/** An example's name as `file=` spells it: "C4 model" → `c4-model`. */
export const fileSlug = (name: string): string =>
  name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function shareFragment(source: string, background?: string): string {
  const p = new URLSearchParams();
  p.set("s", encodeShare(source));
  if (background) p.set("bg", background);
  return p.toString();
}

export function readShare(fragment: string): ShareState {
  const p = new URLSearchParams(fragment.replace(/^#/, ""));
  const s = p.get("s");
  const bg = p.get("bg");
  const file = p.get("file");
  return {
    ...(file && /^[a-z0-9][a-z0-9-]*$/.test(file) ? { file } : {}),
    ...(s ? { source: decodeShare(s) } : {}),
    // a name, never markup: anything that is not one is ignored, and the
    // caller still checks it against the set it knows
    ...(bg && /^[a-z][a-z0-9-]*$/.test(bg) ? { background: bg } : {}),
  };
}
