"use client";
import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

// Firebase web configuration is public. Authorization is enforced by the API.
export const firebaseConfigured = true;

const app = getApps().length ? getApp() : initializeApp({
  apiKey: "AIzaSyDfpwmjCH4utjOY_OXBR1HODOlrf3p8zTY",
  authDomain: "summeros.firebaseapp.com",
  projectId: "summeros",
  appId: "1:476362866156:web:6c8919278b58f7687594c9",
});

export const auth = getAuth(app);
export const firestore = getFirestore(app);
