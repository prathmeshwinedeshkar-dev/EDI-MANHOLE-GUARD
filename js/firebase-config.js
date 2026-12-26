/**
 * ManholeGuard v2.0 — Firebase Modular Configuration (SDK v13.5.1)
 *
 * Replace the placeholder values below with your Firebase project settings
 * from Firebase Console -> Project Settings -> General -> Your Apps.
 *
 * When placeholders remain untouched, the portal automatically runs in
 * full-fidelity local Demo Mode (localStorage + IndexedDB draft queue)
 * so every workflow works out of the box without errors.
 *
 * SECURITY NOTE: Never commit private service-account keys, Telegram bot
 * tokens, or SMTP passwords to frontend source files.
 */

import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import {
  getAuth,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import {
  getFirestore,
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  addDoc,
  updateDoc,
  query,
  orderBy,
  limit,
  onSnapshot
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import {
  getStorage,
  ref as storageRef,
  uploadBytesResumable,
  getDownloadURL
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-storage.js';

export const  FIREBASE_CONFIG = {
  apiKey: "AIzaSyAt-j0lvhX4WX7Qe_j2-b1csISpiVIEDfE",
  authDomain: "manholeguard-b2g.firebaseapp.com",
  projectId: "manholeguard-b2g",
  storageBucket: "manholeguard-b2g.firebasestorage.app",
  messagingSenderId: "1044096356338",
  appId: "1:1044096356338:web:40668c223c5a3d874de56b",
  measurementId: "G-T9R97EMPDZ"
};

export function isFirebaseConfigured() {
  return (
    Boolean(FIREBASE_CONFIG.apiKey) &&
    !FIREBASE_CONFIG.apiKey.startsWith('YOUR_') &&
    Boolean(FIREBASE_CONFIG.projectId) &&
    !FIREBASE_CONFIG.projectId.startsWith('YOUR_')
  );
}

let appInstance = null;
let authInstance = null;
let dbInstance = null;
let storageInstance = null;

if (isFirebaseConfigured()) {
  try {
    appInstance = initializeApp(FIREBASE_CONFIG);
    authInstance = getAuth(appInstance);
    dbInstance = getFirestore(appInstance);
    storageInstance = getStorage(appInstance);
  } catch (err) {
    console.warn('[ManholeGuard] Firebase initialization fell back to Demo Mode:', err);
  }
}

export const fb = {
  configured: Boolean(appInstance && authInstance && dbInstance && storageInstance),
  app: appInstance,
  auth: authInstance,
  db: dbInstance,
  storage: storageInstance,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  addDoc,
  updateDoc,
  query,
  orderBy,
  limit,
  onSnapshot,
  storageRef,
  uploadBytesResumable,
  getDownloadURL
};
