// Online plan stage 40.3: Admin panel (minimal Drift District base design language).
// Shows an "Access denied" card with zero admin controls when !account || account.admin !== true.
// Never mutates balances directly, never hardcodes admin identities or secrets, and never stores secrets in browser storage.
import React, { useState } from "react";
import { Shield, AlertTriangle, Users, Wallet, BookOpen, Activity, KeyRound, Ban, UserX, RotateCcw } from "lucide-react";
import { T, HC, HUD_FONT, HUD_MONO, btnStyle, menuHead } from "./hudTheme.js";

const FREE_REQUEST_LIMIT = 100000;
const FREE_WRITE_LIMIT = 100000;
const WARN_RATIO = 0.8;

const panelCard = {
  background: T.panelSolid,
  border: `1px solid ${T.line}`,
  borderRadius: T.radius,
  boxShadow: "0 16px 40px rgba(0,0,0,0.45)",
  color: T.text,
  fontFamily: HUD_FONT,
};

const sectionBox = {
  borderTop: `1px solid ${T.line}`,
  paddingTop: 16,
  marginTop: 18,
};

const fieldStyle = {
  width: "100%",
  boxSizing: "border-box",
  padding: "8px 10px",
  fontSize: 13,
  fontFamily: HUD_FONT,
  color: T.text,
  background: "rgba(255,255,255,0.05)",
  border: `1px solid ${T.lineStrong}`,
  borderRadius: T.radiusSm,
  outline: "none",
};

const labelStyle = {
  display: "block",
  fontSize: 11.5,
  fontWeight: 500,
  color: T.dim,
  marginBottom: 4,
};

const badge = (color) => ({
  display: "inline-flex",
  alignItems: "center",
  gap: 5,
  padding: "2px 8px",
  borderRadius: 999,
  fontSize: 11,
  fontWeight: 600,
  letterSpacing: 0.3,
  color,
  border: `1px solid ${color === HC.warn ? "rgba(226,163,101,0.4)" : color === HC.bad ? "rgba(239,100,97,0.38)" : color === HC.good ? "rgba(123,211,137,0.35)" : T.lineStrong}`,
  background: color === HC.warn ? "rgba(226,163,101,0.12)" : color === HC.bad ? "rgba(239,100,97,0.12)" : color === HC.good ? "rgba(123,211,137,0.1)" : "rgba(255,255,255,0.05)",
});

const fmtNum = (n) => (Number.isFinite(Number(n)) ? Math.round(Number(n)).toLocaleString("en-US") : "0");
const fmtMoney = (n) => {
  const num = Number(n);
  if (!Number.isFinite(num)) return "$0";
  const sign = num < 0 ? "-" : num > 0 ? "+" : "";
  return `${sign}$${Math.abs(Math.round(num)).toLocaleString("en-US")}`;
};
const fmtTime = (ms) => {
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return "—";
  try { return new Date(n).toISOString().replace("T", " ").slice(0, 16) + " UTC"; } catch { return "—"; }
};

function normalizeUsage(usage, overview) {
  const src = usage || (overview && overview.usage) || null;
  if (!src) return { requests: 0, writes: 0, requestLimit: FREE_REQUEST_LIMIT, writeLimit: FREE_WRITE_LIMIT, day: "", days: [], hasData: false };
  const today = src.today || src;
  const requests = Number(today.requests ?? today.messages ?? 0) || 0;
  const writes = Number(today.writes ?? today.rowsWritten ?? 0) || 0;
  const requestLimit = Number(today.requestLimit ?? src.requestLimit ?? FREE_REQUEST_LIMIT) || FREE_REQUEST_LIMIT;
  const writeLimit = Number(today.writeLimit ?? src.writeLimit ?? FREE_WRITE_LIMIT) || FREE_WRITE_LIMIT;
  const day = typeof today.day === "string" ? today.day : "";
  const days = Array.isArray(src.days) ? src.days : [];
  return { requests, writes, requestLimit, writeLimit, day, days, hasData: true };
}

function MeterBar({ label, value, limit }) {
  const ratio = limit > 0 ? value / limit : 0;
  const pct = Math.max(0, Math.min(100, Math.round(ratio * 100)));
  const warn = ratio >= WARN_RATIO;
  const fillColor = ratio >= 1 ? HC.bad : warn ? HC.warn : T.accent;
  return (
    <div style={{ marginTop: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
        <span style={{ fontSize: 12.5, fontWeight: 500, color: T.text }}>{label}</span>
        <span style={{ fontFamily: HUD_MONO, fontSize: 12, color: warn ? HC.warn : T.dim }}>
          {fmtNum(value)} / {fmtNum(limit)} ({pct}%)
        </span>
      </div>
      <div style={{ height: 6, marginTop: 6, borderRadius: 999, background: HC.track, overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${pct}%`, borderRadius: 999, background: fillColor }} />
      </div>
    </div>
  );
}

function SectionHeading({ icon: Icon, title, right }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 10 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        {Icon && <Icon size={16} strokeWidth={1.75} color={T.dim} aria-hidden="true" />}
        <div style={{ ...menuHead, margin: 0, color: T.dim }}>{title}</div>
      </div>
      {right || null}
    </div>
  );
}

export function AdminPage({
  account,
  overview = null,
  usage = null,
  ledger = [],
  onAction,
  onClose,
  money = true,   // false: no money adjustment form (the live World has no admin money route: /api/admin/money answers 501)
}) {
  const isAdmin = !!(account && account.admin === true);

  const [targetName, setTargetName] = useState("");
  const [reason, setReason] = useState("");
  const [resetConfirm, setResetConfirm] = useState("");
  const [moneyName, setMoneyName] = useState("");
  const [moneyAmount, setMoneyAmount] = useState("");
  const [moneyBalance, setMoneyBalance] = useState("cash");
  const [moneyReason, setMoneyReason] = useState("");
  const [ledgerFilter, setLedgerFilter] = useState("");
  const [statusMsg, setStatusMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [oneTimeRecovery, setOneTimeRecovery] = useState(null);

  if (!isAdmin) {
    return (
      <div
        data-admin-page
        data-admin-denied="1"
        onKeyDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 40,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 16,
          boxSizing: "border-box",
          background: T.scrim,
          backdropFilter: "blur(4px)",
          WebkitBackdropFilter: "blur(4px)",
          pointerEvents: "auto",
          fontFamily: HUD_FONT,
        }}
      >
        <div role="alert" style={{ ...panelCard, width: "min(380px, 100%)", padding: "24px 24px 20px" }}>
          <div style={{ ...menuHead, marginTop: 0 }}>DRIFT DISTRICT</div>
          <div style={{ fontSize: 20, fontWeight: 600, marginTop: 4 }}>Access denied</div>
          <div style={{ fontSize: 13, color: T.dim, marginTop: 8, lineHeight: 1.45 }}>
            This page is restricted to administrator accounts.
          </div>
          {onClose && (
            <button type="button" onClick={onClose} style={{ ...btnStyle(), marginTop: 18 }}>
              Close
            </button>
          )}
        </div>
      </div>
    );
  }

  const meter = normalizeUsage(usage, overview);
  const reqWarn = meter.requestLimit > 0 && meter.requests / meter.requestLimit >= WARN_RATIO;
  const writeWarn = meter.writeLimit > 0 && meter.writes / meter.writeLimit >= WARN_RATIO;
  const usageWarn = reqWarn || writeWarn;

  const users = Array.isArray(overview && overview.users) ? overview.users : [];
  const bannedList = Array.isArray(overview && overview.bannedList) ? overview.bannedList : [];
  const recent = Array.isArray(overview && overview.recent) ? overview.recent : [];
  const ledgerRows = Array.isArray(ledger) ? ledger : [];

  const runAction = async (route, payload, onOk) => {
    if (!onAction || busy) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await onAction(route, payload);
      if (res && res.ok === false) {
        setStatusMsg({ kind: "bad", text: res.error || "Action failed." });
      } else {
        setStatusMsg({ kind: "good", text: "Action completed." });
        if (onOk) onOk(res);
      }
    } catch {
      setStatusMsg({ kind: "bad", text: "Request failed." });
    } finally {
      setBusy(false);
    }
  };

  const handleBan = (banned, nameOverride) => {
    const name = (nameOverride || targetName).trim();
    if (!name) return setStatusMsg({ kind: "bad", text: "Enter a player username." });
    return runAction("/api/admin/ban", { name, banned, reason: reason.trim() });
  };

  const handleKick = (nameOverride) => {
    const name = (nameOverride || targetName).trim();
    if (!name) return setStatusMsg({ kind: "bad", text: "Enter a player username." });
    return runAction("/api/admin/kick", { name, reason: reason.trim() });
  };

  const handleResetPassword = (nameOverride) => {
    const name = (nameOverride || targetName).trim();
    if (!name) return setStatusMsg({ kind: "bad", text: "Enter a player username." });
    return runAction("/api/admin/reset-password", { name }, (res) => {
      if (res && res.recovery) setOneTimeRecovery({ name: res.name || name, code: res.recovery });
    });
  };

  const handleResetPlayer = () => {
    const name = targetName.trim();
    if (!name) return setStatusMsg({ kind: "bad", text: "Enter a player username." });
    if (resetConfirm !== name) {
      return setStatusMsg({ kind: "bad", text: "Type the exact username to confirm save reset." });
    }
    return runAction("/api/admin/reset-player", { name, confirm: resetConfirm }, () => setResetConfirm(""));
  };

  const handleMoney = (e) => {
    if (e) e.preventDefault();
    const name = moneyName.trim();
    const amount = Number(moneyAmount);
    if (!name) return setStatusMsg({ kind: "bad", text: "Enter a player username." });
    if (!Number.isFinite(amount) || !Number.isInteger(amount) || amount === 0) {
      return setStatusMsg({ kind: "bad", text: "Enter a non-zero whole dollar amount." });
    }
    return runAction(
      "/api/admin/money",
      { name, amount, balance: moneyBalance, reason: moneyReason.trim() || "admin_adjust" },
      () => { setMoneyAmount(""); setMoneyReason(""); }
    );
  };

  const keep = (e) => e.stopPropagation();

  return (
    <div
      data-admin-page
      onKeyDown={keep}
      onMouseDown={keep}
      onTouchStart={keep}
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 40,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
        boxSizing: "border-box",
        background: T.scrim,
        backdropFilter: "blur(4px)",
        WebkitBackdropFilter: "blur(4px)",
        pointerEvents: "auto",
        fontFamily: HUD_FONT,
      }}
    >
      <div
        role="dialog"
        aria-label="Admin"
        style={{
          ...panelCard,
          width: "min(860px, 100%)",
          maxHeight: "92vh",
          overflowY: "auto",
          padding: "22px 24px 24px",
          boxSizing: "border-box",
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16 }}>
          <div>
            <div style={{ ...menuHead, marginTop: 0 }}>DRIFT DISTRICT</div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 4 }}>
              <Shield size={18} strokeWidth={1.75} color={T.text} aria-hidden="true" />
              <div style={{ fontSize: 20, fontWeight: 600 }}>Admin</div>
              <span style={badge(T.text)}>{account.name || "Admin"}</span>
            </div>
          </div>
          {onClose && (
            <button type="button" onClick={onClose} style={btnStyle()}>
              Close
            </button>
          )}
        </div>

        {statusMsg && (
          <div
            role="status"
            style={{
              marginTop: 14,
              padding: "9px 12px",
              borderRadius: T.radiusSm,
              fontSize: 12.5,
              color: statusMsg.kind === "bad" ? "#F6B4B1" : HC.good,
              border: `1px solid ${statusMsg.kind === "bad" ? "rgba(239,100,97,0.35)" : "rgba(123,211,137,0.35)"}`,
              background: statusMsg.kind === "bad" ? "rgba(239,100,97,0.1)" : "rgba(123,211,137,0.08)",
            }}
          >
            {statusMsg.text}
          </div>
        )}

        {oneTimeRecovery && (
          <div
            data-recovery-once="1"
            style={{
              marginTop: 14,
              padding: "12px 14px",
              borderRadius: T.radiusSm,
              border: `1px solid ${T.lineStrong}`,
              background: "rgba(255,255,255,0.04)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            <div>
              <div style={{ fontSize: 12, color: T.dim }}>
                One-time recovery code for <strong style={{ color: T.text }}>{oneTimeRecovery.name}</strong> (shown once)
              </div>
              <div style={{ fontFamily: HUD_MONO, fontSize: 16, fontWeight: 600, letterSpacing: 2, marginTop: 4, userSelect: "all" }}>
                {oneTimeRecovery.code}
              </div>
            </div>
            <button type="button" onClick={() => setOneTimeRecovery(null)} style={btnStyle()}>
              Dismiss
            </button>
          </div>
        )}

        {/* Usage meter */}
        <section data-admin-section="usage" style={sectionBox}>
          <SectionHeading
            icon={Activity}
            title="Usage meter"
            right={
              usageWarn ? (
                <span data-usage-warning="1" style={badge(HC.warn)}>
                  <AlertTriangle size={12} strokeWidth={2} aria-hidden="true" />
                  80% limit warning
                </span>
              ) : (
                <span style={{ fontSize: 11.5, color: T.faint, fontFamily: HUD_MONO }}>
                  {meter.day || "Free tier daily limits"}
                </span>
              )
            }
          />
          {!meter.hasData ? (
            <div style={{ fontSize: 12.5, color: T.faint }}>Usage data is not wired yet.</div>
          ) : (
            <div>
              <MeterBar label="Daily requests" value={meter.requests} limit={meter.requestLimit} />
              <MeterBar label="DB writes" value={meter.writes} limit={meter.writeLimit} />
            </div>
          )}
          {meter.days.length > 0 && (
            <div style={{ marginTop: 12, display: "grid", gap: 4 }}>
              {meter.days.slice(0, 7).map((d, i) => (
                <div
                  key={d.day || i}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 12,
                    color: T.dim,
                    padding: "4px 0",
                    borderBottom: `1px solid ${T.line}`,
                  }}
                >
                  <span style={{ fontFamily: HUD_MONO }}>{d.day || "—"}</span>
                  <span style={{ fontFamily: HUD_MONO }}>
                    {fmtNum(d.requests)} req / {fmtNum(d.writes)} writes
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Players & Moderation */}
        <section data-admin-section="moderation" style={sectionBox}>
          <SectionHeading
            icon={Users}
            title="Players & Moderation"
            right={
              <span style={{ fontFamily: HUD_MONO, fontSize: 12, color: T.dim }}>
                {fmtNum(overview && overview.players)} players · {fmtNum(overview && overview.banned)} banned
              </span>
            }
          />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
            <div>
              <label style={labelStyle}>Player username</label>
              <input
                value={targetName}
                onChange={(e) => setTargetName(e.target.value.slice(0, 32))}
                placeholder="Username"
                style={fieldStyle}
              />
            </div>
            <div>
              <label style={labelStyle}>Reason</label>
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value.slice(0, 120))}
                placeholder="Optional note"
                style={fieldStyle}
              />
            </div>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
            <button type="button" disabled={busy} onClick={() => handleKick()} style={{ ...btnStyle(), display: "inline-flex", alignItems: "center", gap: 6 }}>
              <UserX size={14} strokeWidth={1.75} aria-hidden="true" /> Kick
            </button>
            <button type="button" disabled={busy} onClick={() => handleBan(true)} style={{ ...btnStyle("danger"), display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Ban size={14} strokeWidth={1.75} aria-hidden="true" /> Ban
            </button>
            <button type="button" disabled={busy} onClick={() => handleBan(false)} style={btnStyle()}>
              Unban
            </button>
            <button type="button" disabled={busy} onClick={() => handleResetPassword()} style={{ ...btnStyle(), display: "inline-flex", alignItems: "center", gap: 6 }}>
              <KeyRound size={14} strokeWidth={1.75} aria-hidden="true" /> Reset password
            </button>
          </div>

          <div style={{ display: "flex", alignItems: "flex-end", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 200px" }}>
              <label style={labelStyle}>Confirm save reset (type exact username)</label>
              <input
                value={resetConfirm}
                onChange={(e) => setResetConfirm(e.target.value.slice(0, 32))}
                placeholder="Exact username"
                style={fieldStyle}
              />
            </div>
            <button type="button" disabled={busy} onClick={handleResetPlayer} style={{ ...btnStyle("danger"), display: "inline-flex", alignItems: "center", gap: 6 }}>
              <RotateCcw size={14} strokeWidth={1.75} aria-hidden="true" /> Reset player save
            </button>
          </div>

          {bannedList.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <div style={{ fontSize: 11.5, color: T.faint, marginBottom: 6 }}>Ban list</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {bannedList.map((name) => (
                  <div
                    key={name}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "4px 10px",
                      borderRadius: T.radiusSm,
                      border: `1px solid ${T.line}`,
                      fontSize: 12.5,
                    }}
                  >
                    <span>{name}</span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleBan(false, name)}
                      style={{ background: "none", border: "none", padding: 0, color: T.dim, cursor: "pointer", fontSize: 11.5, textDecoration: "underline", fontFamily: HUD_FONT }}
                    >
                      Unban
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {users.length > 0 && (
            <div style={{ marginTop: 14 }}>
              {users.slice(0, 20).map((u) => (
                <div
                  key={u.name}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    padding: "8px 0",
                    borderBottom: `1px solid ${T.line}`,
                    fontSize: 13,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontWeight: 500 }}>{u.name}</span>
                    {u.admin && <span style={badge(HC.blue)}>Admin</span>}
                    {u.banned && <span style={badge(HC.bad)}>Banned</span>}
                  </div>
                  <div style={{ fontFamily: HUD_MONO, fontSize: 11.5, color: T.faint }}>
                    {fmtTime(u.created)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Money adjustment */}
        {money ? (<section data-admin-section="money" style={sectionBox}>
          <SectionHeading icon={Wallet} title="Money adjustment" />
          <form onSubmit={handleMoney}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
              <div>
                <label style={labelStyle}>Player username</label>
                <input
                  value={moneyName}
                  onChange={(e) => setMoneyName(e.target.value.slice(0, 32))}
                  placeholder="Username"
                  style={fieldStyle}
                />
              </div>
              <div>
                <label style={labelStyle}>Amount (+/- whole $)</label>
                <input
                  value={moneyAmount}
                  onChange={(e) => setMoneyAmount(e.target.value.replace(/[^0-9-]/g, "").slice(0, 12))}
                  placeholder="e.g. 5000 or -1000"
                  style={{ ...fieldStyle, fontFamily: HUD_MONO }}
                />
              </div>
              <div>
                <label style={labelStyle}>Balance</label>
                <select
                  value={moneyBalance}
                  onChange={(e) => setMoneyBalance(e.target.value)}
                  style={fieldStyle}
                >
                  <option value="cash">Cash</option>
                  <option value="bank">Bank</option>
                </select>
              </div>
              <div>
                <label style={labelStyle}>Reason</label>
                <input
                  value={moneyReason}
                  onChange={(e) => setMoneyReason(e.target.value.slice(0, 120))}
                  placeholder="Reason"
                  style={fieldStyle}
                />
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginTop: 12, flexWrap: "wrap" }}>
              <span style={{ fontSize: 11.5, color: T.faint }}>
                Server validates and records a ledger row for every change.
              </span>
              <button type="submit" disabled={busy} style={btnStyle("primary")}>
                Apply adjustment
              </button>
            </div>
          </form>
        </section>) : <div data-admin-nomoney style={{ ...sectionBox, fontSize: 12.5, color: T.faint }}>No money controls: only the server changes money (every change is a ledger row you can read below).</div>}

        {/* Ledger */}
        <section data-admin-section="ledger" style={sectionBox}>
          <SectionHeading
            icon={BookOpen}
            title="Ledger"
            right={
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <input
                  value={ledgerFilter}
                  onChange={(e) => setLedgerFilter(e.target.value.slice(0, 32))}
                  placeholder="Filter username"
                  style={{ ...fieldStyle, width: 150, padding: "5px 8px", fontSize: 12 }}
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runAction("/api/admin/ledger", { name: ledgerFilter.trim() || undefined, limit: 50 })}
                  style={{ ...btnStyle(), padding: "5px 10px", fontSize: 12 }}
                >
                  Refresh
                </button>
              </div>
            }
          />
          {ledgerRows.length === 0 ? (
            <div style={{ fontSize: 12.5, color: T.faint }}>No ledger entries to display.</div>
          ) : (
            <div>
              {ledgerRows.map((row, idx) => {
                const amt = Number(row.amount) || 0;
                return (
                  <div
                    key={row.id || idx}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "minmax(90px, 1fr) 70px 100px minmax(100px, 1.5fr) auto",
                      gap: 10,
                      alignItems: "center",
                      padding: "8px 0",
                      borderBottom: `1px solid ${T.line}`,
                      fontSize: 12.5,
                    }}
                  >
                    <span style={{ fontWeight: 500 }}>{row.name || row.userName || "—"}</span>
                    <span style={{ color: T.dim, textTransform: "uppercase", fontSize: 11 }}>{row.balance || "cash"}</span>
                    <span style={{ fontFamily: HUD_MONO, color: amt >= 0 ? HC.good : HC.bad, fontWeight: 600 }}>
                      {fmtMoney(amt)}
                    </span>
                    <span style={{ color: T.dim }}>{row.reason || "—"}</span>
                    <span style={{ fontFamily: HUD_MONO, fontSize: 11, color: T.faint }}>{fmtTime(row.at)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Recent admin actions */}
        <section data-admin-section="audit" style={sectionBox}>
          <SectionHeading icon={Shield} title="Recent admin actions" />
          {recent.length === 0 ? (
            <div style={{ fontSize: 12.5, color: T.faint }}>No admin actions logged yet.</div>
          ) : (
            <div>
              {recent.map((row, idx) => (
                <div
                  key={row.id || idx}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    padding: "8px 0",
                    borderBottom: `1px solid ${T.line}`,
                    fontSize: 12.5,
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span style={badge(T.text)}>{row.action}</span>
                    {row.target && <span style={{ fontWeight: 500 }}>{row.target}</span>}
                    <span style={{ color: T.faint }}>by {row.adminName || "—"}</span>
                  </div>
                  <span style={{ fontFamily: HUD_MONO, fontSize: 11, color: T.faint }}>{fmtTime(row.at)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default AdminPage;
