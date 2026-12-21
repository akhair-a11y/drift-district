// Online plan 31.3: the sign-in screen shown before play when there's no valid session, and the small account chip.
// Calm base look (docs/design-language.md): one dark glass card, hairlines, one light primary button per view.
// The account itself lives in src/game/account.js; this file only draws it. Passwords stay in the inputs' own
// state until submitted and are never stored or logged.
import React, { useState } from "react";
import { T, HUD_FONT, HUD_MONO, btnStyle, menuHead } from "./hudTheme.js";
import { signIn, signUp, recover, playAsGuest } from "../game/account.js";

export const REUSE_NOTE = "Don't reuse a password from another site.";
export const CODE_NOTE = "Write this down. It's the only way back in if you forget your password.";
export const OFFLINE_NOTE = "Sign-in is offline, play as guest.";
const NAME_RE = /^[A-Za-z0-9_]{3,16}$/;

const field = {
  width: "100%", boxSizing: "border-box", marginTop: 6, padding: "10px 12px", fontSize: 14, fontFamily: HUD_FONT,
  color: T.text, background: "rgba(255,255,255,0.05)", border: `1px solid ${T.lineStrong}`, borderRadius: T.radiusSm, outline: "none",
};
const label = { display: "block", fontSize: 12, fontWeight: 500, color: T.dim, marginTop: 14 };
const linkBtn = { background: "none", border: "none", padding: 0, color: T.dim, fontSize: 12.5, fontFamily: HUD_FONT, cursor: "pointer", textDecoration: "underline", textUnderlineOffset: 3 };

// view: "signin" | "create" | "forgot" | "code" (a new recovery code, shown once)
export function AccountPanel({ account, onClose, initialView = "signin" }) {
  const offline = account && account.state === "offline";
  const [view, setView] = useState(initialView);
  const [name, setName] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [newCode, setNewCode] = useState("");

  const go = (v) => { setView(v); setErr(""); setPw(""); setPw2(""); setCode(""); };
  const guest = () => { playAsGuest(); onClose && onClose(); };

  const submit = async (e) => {
    if (e) e.preventDefault();
    if (busy) return;
    const n = name.trim();
    if (view === "create" || view === "forgot") {
      if (!NAME_RE.test(n)) return setErr("Usernames are 3-16 letters, digits or _.");
      if (view === "forgot" && !code.trim()) return setErr("Enter the recovery code you wrote down.");
      if (pw.length < 8) return setErr("Passwords need at least 8 characters.");
      if (pw !== pw2) return setErr("The two passwords don't match.");
    } else if (!n || !pw) return setErr("Enter your username and password.");
    setBusy(true); setErr("");
    const r = view === "create" ? await signUp(n, pw) : view === "forgot" ? await recover(n, code, pw) : await signIn(n, pw);
    setBusy(false); setPw(""); setPw2("");
    if (!r.ok) return setErr(r.error);
    if (r.recovery) { setNewCode(r.recovery); setView("code"); return; }
    onClose && onClose();
  };

  // keys typed here stay here: the game listens on window and would start or drive on them
  const keep = (e) => e.stopPropagation();

  const title = { signin: "Sign in", create: "Create account", forgot: "Reset password", code: "Your recovery code" }[view];
  return (
    <div data-account-panel onKeyDown={keep} onMouseDown={keep} onTouchStart={keep}
      style={{ position: "absolute", inset: 0, zIndex: 35, display: "flex", alignItems: "center", justifyContent: "center", padding: 12, boxSizing: "border-box",
        background: T.scrim, backdropFilter: "blur(4px)", WebkitBackdropFilter: "blur(4px)", pointerEvents: "auto", fontFamily: HUD_FONT, animation: "fadeIn 0.3s ease" }}>
      <div role="dialog" aria-label={title} style={{ width: "min(380px, 100%)", maxHeight: "100%", overflowY: "auto", boxSizing: "border-box", padding: "24px 24px 20px",
        background: T.panelSolid, border: `1px solid ${T.line}`, borderRadius: 14, boxShadow: "0 24px 60px rgba(0,0,0,0.5)", color: T.text }}>
        <div style={{ fontSize: 10.5, letterSpacing: 1.6, color: T.faint, fontWeight: 600 }}>DRIFT DISTRICT</div>
        <div style={{ fontSize: 20, fontWeight: 600, marginTop: 4 }}>{title}</div>

        {offline && view !== "code" && (
          <div data-offline-note style={{ marginTop: 12, padding: "9px 12px", borderRadius: T.radiusSm, border: `1px solid ${T.line}`, fontSize: 12.5, color: T.dim }}>{OFFLINE_NOTE}</div>
        )}

        {view === "code" ? (
          <div>
            <div style={{ marginTop: 14, fontSize: 13, color: T.dim, lineHeight: 1.45 }}>{CODE_NOTE}</div>
            <div data-recovery-code style={{ marginTop: 14, padding: "14px 12px", textAlign: "center", fontFamily: HUD_MONO, fontSize: 18, fontWeight: 600, letterSpacing: 2,
              border: `1px solid ${T.lineStrong}`, borderRadius: T.radiusSm, userSelect: "all", wordBreak: "break-all" }}>{newCode}</div>
            <button autoFocus style={{ ...btnStyle("primary"), width: "100%", marginTop: 18, padding: "11px 0" }}
              onClick={() => { setNewCode(""); onClose && onClose(); }}>I wrote it down, continue</button>
          </div>
        ) : (
          <form onSubmit={submit} noValidate>
            {view !== "forgot" && (
              <div style={{ display: "flex", gap: 6, marginTop: 16 }}>
                {[["signin", "Sign in"], ["create", "Create account"]].map(([v, t]) => (
                  <button key={v} type="button" onClick={() => go(v)} aria-pressed={view === v}
                    style={{ flex: 1, padding: "7px 0", borderRadius: T.radiusSm, fontSize: 12.5, fontWeight: view === v ? 600 : 500, fontFamily: HUD_FONT, cursor: "pointer",
                      background: view === v ? T.sel : "transparent", color: view === v ? T.text : T.dim, border: `1px solid ${view === v ? T.lineStrong : T.line}` }}>{t}</button>
                ))}
              </div>
            )}
            <label style={label}>Username
              <input value={name} onChange={(e) => setName(e.target.value.slice(0, 16))} autoFocus autoComplete="username" autoCapitalize="none" spellCheck={false}
                name="username" maxLength={16} style={field} />
            </label>
            {view === "forgot" && (
              <label style={label}>Recovery code
                <input value={code} onChange={(e) => setCode(e.target.value.slice(0, 24))} autoComplete="off" autoCapitalize="characters" spellCheck={false}
                  name="recovery" placeholder="XXXX-XXXX-XXXX-XXXX" style={{ ...field, fontFamily: HUD_MONO, letterSpacing: 1 }} />
              </label>
            )}
            <label style={label}>{view === "forgot" ? "New password" : "Password"}
              <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} name="password" maxLength={128}
                autoComplete={view === "signin" ? "current-password" : "new-password"} style={field} />
            </label>
            {view !== "signin" && (
              <label style={label}>Type it again
                <input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} name="password2" maxLength={128} autoComplete="new-password" style={field} />
              </label>
            )}
            {view === "create" && <div data-reuse-note style={{ fontSize: 12, color: T.faint, marginTop: 8 }}>{REUSE_NOTE}</div>}
            {err && <div role="alert" style={{ marginTop: 12, fontSize: 12.5, color: "#F6B4B1", lineHeight: 1.4 }}>{err}</div>}
            <button type="submit" disabled={busy || offline} style={{ ...btnStyle(offline ? undefined : "primary"), width: "100%", marginTop: 18, padding: "11px 0",
              opacity: busy || offline ? 0.55 : 1, cursor: busy || offline ? "default" : "pointer" }}>
              {busy ? "One moment…" : view === "create" ? "Create account" : view === "forgot" ? "Set new password" : "Sign in"}
            </button>
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12, minHeight: 18 }}>
              {view === "signin" && <button type="button" style={linkBtn} onClick={() => go("forgot")}>Forgot password</button>}
              {view === "forgot" && <button type="button" style={linkBtn} onClick={() => go("signin")}>Back to sign in</button>}
            </div>
          </form>
        )}

        {view !== "code" && (
          <div style={{ borderTop: `1px solid ${T.line}`, marginTop: 14, paddingTop: 14 }}>
            <button data-guest type="button" onClick={guest} style={{ ...btnStyle(offline ? "primary" : undefined), width: "100%", padding: "10px 0" }}>Play as guest</button>
            <div style={{ fontSize: 11.5, color: T.faint, marginTop: 8, lineHeight: 1.4, textAlign: "center" }}>Guests play the full game. Nothing is saved to an account.</div>
          </div>
        )}
      </div>
    </div>
  );
}

// the small account chip: the username and Sign out (or Guest and Sign in); shown before play and while paused
export function AccountChip({ account, onSignOut, onSignIn }) {
  if (!account || account.state === "loading") return null;
  const signed = account.state === "signed";
  return (
    <div data-account-chip onKeyDown={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}
      style={{ position: "absolute", top: 10, left: "50%", transform: "translateX(-50%)", zIndex: 21, display: "flex", alignItems: "center", gap: 10,
        padding: "5px 6px 5px 12px", borderRadius: 999, background: T.panelSolid, border: `1px solid ${T.line}`, fontFamily: HUD_FONT,
        fontSize: 12.5, color: T.text, pointerEvents: "auto", whiteSpace: "nowrap" }}>
      <span style={{ ...menuHead, margin: 0, fontSize: 10 }}>{signed ? "Signed in" : "Guest"}</span>
      {signed && <span style={{ fontWeight: 600 }}>{account.name}</span>}
      <button type="button" onClick={signed ? onSignOut : onSignIn}
        style={{ ...btnStyle(), padding: "4px 10px", fontSize: 11.5, borderRadius: 999 }}>{signed ? "Sign out" : "Sign in"}</button>
    </div>
  );
}
