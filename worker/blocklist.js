/*
  Online plan stage 31.2: usernames that are refused. A short list of slurs and hate words, matched anywhere in the
  name after lower-casing and undoing common digit swaps (0->o, 1->i, 3->e, 4->a, 5->s, 7->t; underscores ignored). Words that sit inside ordinary words ("spicy", "torpedo")
  are left out on purpose. Stored encoded
  so the words don't sit in plain text in the repo; add to the list by decoding, editing and encoding again.
*/
const LIST = atob("bmlnZ2VyLG5pZ2dhLGZhZ2dvdCxyZXRhcmQsa2lrZSxjaGluayx0cmFubnksY3VudCx3aG9yZSxzbHV0LGhpdGxlcixyYXBpc3QscGFlZG8sZHlrZSx3ZXRiYWNrLGJlYW5lcixyYWdoZWFkLHRvd2VsaGVhZCxnb29r").split(",");
const unswap = (s) => s.toLowerCase().replace(/0/g, "o").replace(/1/g, "i").replace(/3/g, "e").replace(/4/g, "a").replace(/5/g, "s").replace(/7/g, "t").replace(/_/g, "");
export function blockedName(name) {
  const n = unswap(String(name || ""));
  return LIST.some((w) => n.includes(w));
}
