import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import { getAnalytics } from "firebase/analytics";

const firebaseConfig = {
  apiKey: "AIzaSyAs6t9W_kV8VUZ5AAAxEVGd9l7fmWbXKCc",
  authDomain: "dimond-top-up-ebaef.firebaseapp.com",
  databaseURL: "https://dimond-top-up-ebaef-default-rtdb.firebaseio.com",
  projectId: "dimond-top-up-ebaef",
  storageBucket: "dimond-top-up-ebaef.appspot.com",
  messagingSenderId: "692231153559",
  appId: "1:692231153559:web:2b8e1334ac8955fcea06d2",
  measurementId: "G-MKFFCQK30P"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

// Analytics is optional and might fail in some environments
try {
  getAnalytics(app);
} catch (e) {
  console.warn("Firebase Analytics failed to initialize:", e);
}
