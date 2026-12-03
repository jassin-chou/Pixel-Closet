// Firebase: Google sign-in + each user's own Firestore space (users/{uid}/...).
// When the VITE_FIREBASE_* variables are missing the app runs in local preview mode instead.
import { initializeApp } from 'firebase/app';
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult,
  onAuthStateChanged, signOut,
} from 'firebase/auth';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  doc, collection, setDoc, getDoc, deleteDoc, onSnapshot,
} from 'firebase/firestore';

const env = import.meta.env;
const config = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  appId: env.VITE_FIREBASE_APP_ID,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
};

export const hasFirebase = Boolean(config.apiKey && config.projectId && config.authDomain);

let auth = null;
let fdb = null;
if (hasFirebase) {
  const app = initializeApp(config);
  auth = getAuth(app);
  auth.languageCode = 'zh-TW';
  fdb = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });
  getRedirectResult(auth).catch(() => {});
}

// Small wrappers so the app code talks to one simple shape.
function wrapDoc(ref) {
  return {
    id: ref.id,
    set: (data, merge = false) => setDoc(ref, data, merge ? { merge: true } : undefined),
    get: async () => {
      const s = await getDoc(ref);
      return { exists: s.exists(), data: () => s.data() };
    },
    delete: () => deleteDoc(ref),
  };
}
function wrapCol(ref) {
  return {
    doc: (id) => wrapDoc(doc(ref, id)),
    onSnapshot: (next, error) =>
      onSnapshot(
        ref,
        (s) => next({ metadata: s.metadata, docs: s.docs.map((d) => ({ id: d.id, data: () => d.data() })) }),
        error,
      ),
  };
}

/** The signed-in user's root document, with its sub-collections. */
export function userSpace(uid) {
  const ref = doc(fdb, 'users', uid);
  return Object.assign(wrapDoc(ref), { collection: (name) => wrapCol(collection(ref, name)) });
}

export function watchAuth(cb) {
  if (!auth) return () => {};
  return onAuthStateChanged(auth, cb);
}

export async function login() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    await signInWithPopup(auth, provider);
  } catch (e) {
    const code = e && e.code;
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-environment' || code === 'auth/cancelled-popup-request') {
      return signInWithRedirect(auth, provider);
    }
    if (code === 'auth/popup-closed-by-user') return null;
    throw e;
  }
  return null;
}

export const logout = () => (auth ? signOut(auth) : Promise.resolve());

export async function idToken() {
  if (!auth) return import.meta.env.VITE_TEST_AI ? 'test-token' : null; // only for automated UI tests
  return auth.currentUser ? auth.currentUser.getIdToken() : null;
}
