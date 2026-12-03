"use client";
import { useState } from "react";
import {
  createUserWithEmailAndPassword, GoogleAuthProvider, reload,
  sendEmailVerification, signInWithEmailAndPassword, signInWithPopup, signOut,
  type User,
} from "firebase/auth";
import { auth, firebaseConfigured } from "./firebase-client";

export default function Login({ user }: { user: User | null }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const act = async (action: () => Promise<unknown>) => {
    setBusy(true); setError(""); setNotice("");
    try { await action(); }
    catch (e) { setError(e instanceof Error ? e.message : "Sign-in failed."); }
    finally { setBusy(false); }
  };
  return <main className="login-screen"><section className="login-card">
    <div className="eyebrow">SUMMER PRELOVED</div>
    <h1>Welcome to summerOS</h1>
    <p className="muted">Your private business workspace.</p>
    {!firebaseConfigured && <div className="error">Firebase web app configuration is missing.</div>}
    {user && !user.emailVerified ? <>
      <p>Check your inbox and verify <strong>{user.email}</strong> before opening the workspace.</p>
      <div className="actions">
        <button className="btn primary" disabled={busy} onClick={() => act(async () => { await reload(user); await user.getIdToken(true); if (user.emailVerified) window.location.reload(); else setNotice("Verification is still pending."); })}>I verified my email</button>
        <button className="btn" disabled={busy} onClick={() => act(async () => { await sendEmailVerification(user); setNotice("Verification email sent."); })}>Resend email</button>
        <button className="btn" onClick={() => signOut(auth)}>Use another account</button>
      </div>
    </> : <form onSubmit={e => { e.preventDefault(); void act(() => signInWithEmailAndPassword(auth, email, password)); }}>
      <label className="field"><span>Email</span><input className="input" type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
      <label className="field"><span>Password</span><input className="input" type="password" required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /></label>
      <div className="actions"><button className="btn primary" disabled={busy || !firebaseConfigured}>Sign in</button>
        <button className="btn" type="button" disabled={busy || !firebaseConfigured} onClick={() => act(async () => { const credential = await createUserWithEmailAndPassword(auth, email, password); await sendEmailVerification(credential.user); setNotice("Verification email sent."); })}>Create account</button></div>
      <div className="divider" />
      <button className="btn" type="button" disabled={busy || !firebaseConfigured} onClick={() => act(() => signInWithPopup(auth, new GoogleAuthProvider()))}>Continue with Google</button>
      <p className="helper">Employees can sign in after the owner adds their email in Team & Access.</p>
    </form>}
    {notice && <div className="notice">{notice}</div>}{error && <div className="error">{error}</div>}
  </section></main>;
}
