// Sign-in dialog (#authDialog): password sign-in, account creation, email magic link and "Forgot password?" (reset
// email), via Supabase Auth. #pwDialog sets a new password: opened by the reset link (PASSWORD_RECOVERY event: the
// link signs the user in, then asks for the new password) or by "Change password" on the Account page (openPasswordDialog).
// Email links redirect to this page (must be listed in Supabase → Auth → URL Configuration). onUser(user | null) is
// called on load (INITIAL_SESSION) and on every sign-in / sign-out; app.js then switches LocalStore ↔ CloudStore.
// Sign-out (audit 2026-11-23, section 4): "Sign out" asks for confirmation in #signOutDialog, with "Also delete my CVs and
// the app's data from this device" for shared computers (every "hk.*" key except language and theme, then a reload). A
// sign-out the user did not ask for (session ended elsewhere, refresh token refused, storage cleared) opens the sign-in
// dialog with "You were signed out…" instead of switching to guest mode silently. account.js calls leaving() before its
// own signOut (account deletion). "hk.accountUsed" remembers that an account was used on this device, so the tracker can
// tell a guest that their applications are in their account (applications.js); it never leaves the browser.
// Checks before Supabase (bug found in the auth logs, 2026-12-10: a visitor's "Create account" with empty fields became
// an anonymous sign-up, "Anonymous sign-ins are disabled", then a refused password, then a repeated click hit the e-mail
// rate limit): the e-mail and password are checked first, the password rules of the project (8+ characters, lowercase,
// capital, digit, symbol; Supabase → Auth → Password requirements) are shown and checked by passwordProblems(), the
// buttons are disabled while a request runs, and Supabase's known errors are shown in the interface language (authError).
// The sign-up message never says whether an address already has an account.
import { sb, EMAIL_LINK } from "./supabase.js";
import { $, toast, ls } from "./lib.js";

export const ACCOUNT_USED = "hk.accountUsed";
let signingOut = false; // set by our own sign-outs, so SIGNED_OUT is not reported as unexpected
export const leaving = () => { signingOut = true; };
const KEEP = new Set(["hk.lang", "hk.theme"]);
function wipeDevice() { ls.keys().filter((k) => !KEEP.has(k)).forEach((k) => ls.del(k)); }
import { t } from "./i18n.js";

// The symbols Supabase counts: a space or an accented letter is not one.
const SYMBOLS = "!@#$%^&*()_+-=[]{};'\\:\"|<>?,./`~";

// What a new password lacks, as texts to show ([] = fine). Same rules as the Supabase project (sign-up and new password).
export function passwordProblems(p) {
  const out = [];
  if (p.length < 8) out.push(t("at least 8 characters"));
  if (!/[a-z]/.test(p)) out.push(t("a lowercase letter"));
  if (!/[A-Z]/.test(p)) out.push(t("a capital letter"));
  if (!/[0-9]/.test(p)) out.push(t("a digit"));
  if (![...p].some((c) => SYMBOLS.includes(c))) out.push(t("a symbol"));
  return out;
}
const weakMsg = (miss) => t("The password needs: {list}.", { list: miss.join(", ") });

// Supabase Auth errors in the interface language; anything unknown keeps Supabase's own message.
export function authError(e) {
  const code = e?.code || "", m = String(e?.message || "");
  if (code === "invalid_credentials" || /invalid login credentials/i.test(m)) return t("Wrong e-mail or password. New here? Use Create account.");
  if (code === "email_not_confirmed" || /email not confirmed/i.test(m)) return t("Confirm your e-mail first: open the link we sent you, then sign in.");
  if (code === "user_already_exists" || /already registered/i.test(m)) return t("An account already exists for this address. Sign in, or use Forgot password?");
  if (code === "weak_password" || /password should/i.test(m)) return t("This password is too weak. Use at least 8 characters with a lowercase letter, a capital, a digit and a symbol.");
  if (code === "over_email_send_rate_limit" || code === "over_request_rate_limit" || /only request this after|rate limit/i.test(m)) return t("Too many attempts in a short time. Wait a minute, then try again.");
  if (code === "anonymous_provider_disabled" || code === "validation_failed") return t("Enter your e-mail address and a password.");
  if (code === "same_password") return t("Choose a password different from the current one.");
  return m || t("Something went wrong. Try again.");
}

// New password for the signed-in user (reset link, or Account page → Change password).
export function openPasswordDialog(recovery = false) {
  const dlg = $("#pwDialog");
  $("#pwForm").reset();
  $("#pwMsg").textContent = recovery ? t("Your reset link worked. Choose a new password to finish.") : "";
  $("#pwMsg").style.color = recovery ? "var(--ok)" : "var(--warn)";
  if (!dlg.open) dlg.showModal();
  $("#newPassword").focus();
}

function initPasswordDialog() {
  const dlg = $("#pwDialog"), msg = $("#pwMsg");
  $("#pwClose").onclick = () => dlg.close();
  $("#pwForm").onsubmit = async (ev) => {
    ev.preventDefault();
    const p1 = $("#newPassword").value, p2 = $("#newPassword2").value;
    msg.style.color = "var(--warn)";
    const miss = passwordProblems(p1);
    if (miss.length) { msg.textContent = weakMsg(miss); return; }
    if (p1 !== p2) { msg.textContent = t("The two passwords are different."); return; }
    $("#pwSave").disabled = true;
    try {
      const { error } = await sb.auth.updateUser({ password: p1 });
      if (error) throw error;
      dlg.close();
      toast(t("Password changed."));
    } catch (e) { msg.textContent = authError(e); }
    finally { $("#pwSave").disabled = false; }
  };
}

export function initAuth({ onUser }) {
  const dlg = $("#authDialog"), msg = $("#authMsg");
  const creds = () => ({ email: $("#email").value.trim(), password: $("#password").value });
  const redirect = location.origin + location.pathname;

  const buttons = ["#doSignIn", "#doSignUp", "#doMagic", "#doForgot"];
  let busy = false;
  const warn = (text, focus) => { msg.style.color = "var(--warn)"; msg.textContent = text; if (focus) $(focus).focus(); };
  // One request at a time: a second click while Supabase answers would send a second e-mail (rate limit).
  async function run(fn, okMsg) {
    if (busy) return;
    busy = true;
    buttons.forEach((b) => { $(b).disabled = true; });
    msg.textContent = "";
    try {
      const { data, error } = await fn();
      if (error) throw error;
      const text = typeof okMsg === "function" ? okMsg(data) : okMsg;
      if (text) { msg.style.color = "var(--ok)"; msg.textContent = text; } else dlg.close();
    } catch (e) { warn(authError(e)); }
    finally { busy = false; buttons.forEach((b) => { $(b).disabled = false; }); }
  }
  // The e-mail (and the password, unless only a link is asked for) must be there before anything is sent.
  function checked(needPassword) {
    const { email, password } = creds();
    if (!email || !$("#email").checkValidity()) { warn(t("Enter a valid e-mail address."), "#email"); return null; }
    if (needPassword && !password) { warn(t("Enter your password."), "#password"); return null; }
    return { email, password };
  }

  $("#authOpen").onclick = () => { msg.textContent = ""; $("#authNotice").hidden = true; dlg.showModal(); };
  $("#authClose").onclick = () => dlg.close();
  const out = $("#signOutDialog");
  $("#signOut").onclick = () => { $("#signOutWipe").checked = false; out.showModal(); };
  $("#signOutCancel").onclick = () => out.close();
  $("#signOutConfirm").onclick = async () => {
    const wipe = $("#signOutWipe").checked;
    leaving();
    await sb.auth.signOut().catch(() => {});
    out.close();
    if (wipe) { wipeDevice(); location.reload(); } else toast(t("Signed out."));
  };
  $("#doSignIn").onclick = () => {
    const c = checked(true);
    if (c) run(() => sb.auth.signInWithPassword(c));
  };
  // An address already registered gets no e-mail and no error from Supabase: the message covers both cases without
  // saying which one it is (same rule as "Forgot password?" below).
  $("#doSignUp").onclick = () => {
    const c = checked(true);
    if (!c) return;
    const miss = passwordProblems(c.password);
    if (miss.length) { warn(weakMsg(miss), "#password"); return; }
    run(() => sb.auth.signUp({ ...c, options: { emailRedirectTo: redirect } }),
      (data) => data?.session ? "" : t("Almost done: open the link we e-mail you to confirm, then sign in. No e-mail? You may already have an account: sign in, or use Forgot password?"));
  };
  $("#doMagic").onclick = () => {
    const c = checked(false);
    if (c) run(() => sb.auth.signInWithOtp({ email: c.email, options: { emailRedirectTo: redirect } }), t("Link sent. Open it on this device."));
  };
  // The same message whether or not an account exists for this address (nobody can test which e-mails are registered).
  $("#doForgot").onclick = () => {
    const email = creds().email;
    if (!email || !$("#email").checkValidity()) { warn(t("Enter your email address above first."), "#email"); return; }
    run(() => sb.auth.resetPasswordForEmail(email, { redirectTo: redirect }),
      t("If an account exists for this address, we sent a link to choose a new password. Open it on this device."));
  };
  initPasswordDialog();

  // Fires INITIAL_SESSION on load, then SIGNED_IN / SIGNED_OUT. Defer to avoid auth-lock deadlocks.
  // A reset link signs the user in, then asks for the new password (once). Supabase emits PASSWORD_RECOVERY while the
  // client starts, before this listener exists, so the link is also read from the address (supabase.js EMAIL_LINK).
  let recovery = EMAIL_LINK.recovery;
  if (EMAIL_LINK.error) {
    if (location.hash.includes("error")) history.replaceState(null, "", location.pathname + location.search);
    toast(t("This e-mail link has expired or was already used. Ask for a new one."));
  }
  let signedIn = false;
  sb.auth.onAuthStateChange((event, session) => setTimeout(() => {
    if (session) ls.set(ACCOUNT_USED, "1");
    // Signed out without asking: say so and offer to sign in again, instead of a silent switch to guest mode.
    if (event === "SIGNED_OUT" && signedIn && !signingOut) {
      msg.textContent = ""; $("#authNotice").hidden = false;
      if (!dlg.open) dlg.showModal();
    }
    if (event === "SIGNED_OUT") signingOut = false;
    signedIn = Boolean(session);
    onUser(session?.user ?? null);
    if (session && (recovery || event === "PASSWORD_RECOVERY")) { recovery = false; dlg.close(); openPasswordDialog(true); }
  }, 0));
}
