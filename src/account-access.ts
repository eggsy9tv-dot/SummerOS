import { doc, setDoc, updateDoc, serverTimestamp } from "firebase/firestore";
import { sendPasswordResetEmail } from "firebase/auth";
import { auth, firestore } from "../app/firebase-client";
import { isUsernameEmail } from "./username";
const normalized=(email:string)=>email.trim().toLowerCase();
export async function requestPasswordReset(email:string) {
 const target=normalized(email);
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target)||target.length>200)throw Error("Enter a valid email address.");
 try { await setDoc(doc(firestore,"password_requests",target),{email:target,status:"Pending",requested_at:serverTimestamp(),reviewed_at:null,reviewed_by:null}); }
 catch(e){if((e as {code?:string}).code!=="permission-denied")throw e;}
}
export async function requestWorkspaceAccess(){
 const u=auth.currentUser;
 if(!u?.email||(!u.emailVerified&&!isUsernameEmail(u.email)))throw Error("Verify your email first.");
 const email=normalized(u.email);
 try{await setDoc(doc(firestore,"access_requests",email),{email,requested_at:serverTimestamp()});}
 catch(e){if((e as {code?:string}).code!=="permission-denied")throw e;}
}
export async function reviewPasswordRequest(email:string,send:boolean,tracked:boolean){
 const u=auth.currentUser;if(!u?.email)throw Error("Sign in first.");
 if(send)await sendPasswordResetEmail(auth,email);
 if(tracked)await updateDoc(doc(firestore,"password_requests",email),{status:send?"Email sent":"Dismissed",reviewed_by:normalized(u.email),reviewed_at:serverTimestamp()});
}
