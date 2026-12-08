"use client";
import { useState } from "react";
import {
  createUserWithEmailAndPassword, GoogleAuthProvider, reload,
  sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signOut,
  type User,
} from "firebase/auth";
import { auth, firebaseConfigured } from "./firebase-client";
import { requestPasswordReset } from "../src/account-access";
import { loginEmail, isUsernameEmail } from "../src/username";

export default function Login({ user }: { user: User | null }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [forgot,setForgot]=useState(false);
  const [register,setRegister]=useState(false);
  const [confirm,setConfirm]=useState("");
  const act = async (action: () => Promise<unknown>) => {
    setBusy(true); setError(""); setNotice("");
    try { await action(); }
    catch (e) { const code=(e as {code?:string}).code||"";const messages:Record<string,string>={"auth/invalid-email":"Enter a valid email address, such as name@example.com.","auth/missing-password":"Enter your password.","auth/weak-password":"Choose a stronger password with at least 6 characters.","auth/email-already-in-use":"An account already exists for this email. Sign in or use Forgot password.","auth/invalid-credential":"Incorrect email or password. Check your details or use Forgot password.","auth/wrong-password":"Incorrect email or password.","auth/user-not-found":"Incorrect email or password.","auth/too-many-requests":"Too many attempts. Please try again later.","auth/network-request-failed":"Connection problem. Check your internet and try again.","auth/operation-not-allowed":"This sign-in method is not enabled. Contact the administrator.","auth/popup-blocked":"Your browser blocked the Google sign-in window. Allow pop-ups or use email sign-in.","auth/popup-closed-by-user":"Google sign-in was cancelled."};setError(messages[code]||(code.startsWith("auth/")?"Unable to complete the request. Please try again or contact the administrator.":e instanceof Error?e.message:"Unable to complete the request.")); }
    finally { setBusy(false); }
  };
  return <main className="login-screen"><section className="login-card">
    <div className="login-brand"><img src="/images/summer-brand.webp" alt="Summer Preloved logo" width="112" height="112"/><div className="eyebrow">SUMMER PRELOVED</div></div>
    <h1 className="login-welcome"><span className="welcome-kicker">Welcome to</span><span className="summer-wordmark">Summer<span>OS</span></span></h1>
    <p className="muted">Your private business workspace.</p>
    {!firebaseConfigured && <div className="error">Firebase web app configuration is missing.</div>}
    {user && !user.emailVerified && !isUsernameEmail(user.email) ? <>
      <p>Check your inbox and verify <strong>{user.email}</strong> before opening the workspace.</p>
      <div className="actions">
        <button className="btn primary" disabled={busy} onClick={() => act(async () => { await reload(user); await user.getIdToken(true); if (user.emailVerified) window.location.reload(); else setNotice("Verification is still pending."); })}>I verified my email</button>
        <button className="btn" disabled={busy} onClick={() => act(async () => { await sendEmailVerification(user); setNotice("Verification email sent."); })}>Resend email</button>
        <button className="btn" onClick={() => signOut(auth)}>Use another account</button>
      </div>
    </> : forgot ? <form onSubmit={e=>{e.preventDefault();void act(async()=>{await requestPasswordReset(email);setNotice("If this email is assigned to the workspace, your request has been sent for administrator review. An approved reset link will arrive in your inbox.");})}}>
      <h2>Forgot password?</h2><p className="helper">Enter your registered email to request a reset from the administrator. You will create your own new password through a secure Firebase email link.</p>
      <label className="field"><span>Email</span><input className="input" type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label>
      <div className="actions"><button className="btn primary" disabled={busy}>Request password reset</button><button type="button" className="btn" disabled={busy} onClick={()=>{setForgot(false);setNotice("");setError("")}}>Back to sign in</button></div>
      <button type="button" className="btn" disabled={busy} onClick={()=>void act(async()=>{if(!email.trim()||!email.includes("@"))throw Error("Enter your registered email.");try{await sendPasswordResetEmail(auth,email.trim())}catch(e){if(!["auth/user-not-found","auth/invalid-credential"].includes((e as {code?:string}).code||""))throw e}setNotice("If this email has an eligible account, a password reset link has been sent. Check your inbox and spam folder.")})}>Send recovery email directly</button>
    </form> : <form onSubmit={e=>{
      e.preventDefault();
      const values=new FormData(e.currentTarget);
      const identity=String(values.get("email")||"").trim(),secret=String(values.get("password")||""),confirmation=String(values.get("confirm")||"");
      void act(async()=>{
        const address=loginEmail(identity);
        if(address.length>254||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address))throw Error("Enter a valid email address or username.");
        if(!secret)throw Error("Enter your password.");
        if(register){
          if(secret.length<6)throw Error("Choose a password with at least 6 characters.");
          if(secret!==confirmation)throw Error("The passwords do not match.");
          const credential=await createUserWithEmailAndPassword(auth,address,secret);
          setPassword("");setConfirm("");
          if(!isUsernameEmail(address)) await sendEmailVerification(credential.user);
          setNotice(isUsernameEmail(address)?"Username created. Ask the Owner or Super Admin to assign your role before entering the workspace.":"Verification email sent. Check your inbox and spam folder.");
        }else await signInWithEmailAndPassword(auth,address,secret);
      });
    }}>
      {register&&<><h2>Create your account</h2><p className="helper">Choose a username or use an email address. Username accounts need no Gmail address. The Owner must still assign access.</p></>}
      <label className="field"><span>Username or email</span><input className="input" name="email" type="text" required autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={email} onChange={e=>setEmail(e.target.value)}/></label>
      <label className="field"><span>Password</span><input className="input" name="password" type="password" required minLength={register?6:undefined} autoComplete={register?"new-password":"current-password"} value={password} onChange={e=>setPassword(e.target.value)}/></label>
      {register&&<label className="field"><span>Confirm password</span><input className="input" name="confirm" type="password" required minLength={6} autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>}
      <div className="actions"><button className="btn primary" type="submit" disabled={busy||!firebaseConfigured}>{busy?"Please wait":register?"Create account":"Sign in"}</button><button className="btn" type="button" disabled={busy||!firebaseConfigured} onClick={()=>{setRegister(v=>!v);setPassword("");setConfirm("");setError("");setNotice("")}}>{register?"Back to sign in":"Create account"}</button></div>
      {!register&&<button type="button" className="forgot-link" onClick={()=>{setForgot(true);setError("");setNotice("");setPassword("")}}>Forgot password?</button>}
      <div className="divider" />
      <button className="btn" type="button" disabled={busy||!firebaseConfigured} onClick={()=>act(()=>signInWithPopup(auth,new GoogleAuthProvider()))}>Continue with Google</button>
      <p className="helper">New accounts wait for the Owner or Super Admin to assign access. Email accounts also need email verification. Username accounts have no email recovery; keep your password safe.</p>
    </form>}
    {notice && <div className="notice">{notice}</div>}{error && <div className="error">{error}</div>}
  </section></main>;
}
