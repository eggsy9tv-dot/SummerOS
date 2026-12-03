"use client";
import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";

export const firebaseConfigured = Boolean(
  process.env.NEXT_PUBLIC_FIREBASE_API_KEY && process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
);

const app = getApps().length ? getApp() : initializeApp({
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "missing-config",
  authDomain: "summeros.firebaseapp.com",
  projectId: "summeros",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "missing-config",
});

export const auth = getAuth(app);
