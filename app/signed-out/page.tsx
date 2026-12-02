import { chatGPTSignInPath } from "../chatgpt-auth";

export const dynamic = "force-dynamic";

export default function SignedOut() {
  return <main className="auth-page">
    <div className="auth-card">
      <div className="auth-brand"><span>S</span><strong>summer<span>OS</span></strong></div>
      <p className="auth-kicker">SUMMER PRELOVED WORKSPACE</p>
      <h1>You have signed out.</h1>
      <p>Your business records are protected. Sign in with an account the owner has added to Summer OS to continue.</p>
      <a className="btn primary auth-button" href={chatGPTSignInPath("/")} target="_top">Sign in with ChatGPT</a>
    </div>
  </main>;
}
