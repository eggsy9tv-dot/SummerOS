import assert from 'node:assert/strict';
import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from 'firebase/auth';

const app=initializeApp({apiKey:'test-api-key',authDomain:'summeros-rules-test.firebaseapp.com',projectId:'summeros-rules-test'});
const auth=getAuth(app);
connectAuthEmulator(auth,`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`,{disableWarnings:true});
const identity='maria@users.summeros.invalid',password='unique-test-password-123';
const created=await createUserWithEmailAndPassword(auth,identity,password);
assert.equal(created.user.email,identity);
assert.equal(created.user.emailVerified,false);
await signOut(auth);
const signedIn=await signInWithEmailAndPassword(auth,identity,password);
assert.equal(signedIn.user.uid,created.user.uid);
console.log('Username-only Firebase Auth registration and login passed.');
