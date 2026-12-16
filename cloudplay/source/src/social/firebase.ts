import { initializeApp, getApps } from 'firebase/app';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  inMemoryPersistence,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  UserCredential,
} from 'firebase/auth';
import {
  doc,
  Firestore,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const HOSTED_STUDIO_URL =
  'https://ais-pre-nvduhgkaigknuzipoo5d5j-538764748441.us-east5.run.app';

export function isTauriDesktopHost(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.location.hostname === 'tauri.localhost' ||
    '__TAURI_INTERNALS__' in window
  );
}

export function isEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);

const firestoreDatabaseId =
  'firestoreDatabaseId' in firebaseConfig &&
  typeof (firebaseConfig as { firestoreDatabaseId?: unknown }).firestoreDatabaseId === 'string' &&
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId?.trim()
    ? (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId
    : undefined;

function createSafeFirestore(): Firestore {
  try {
    return firestoreDatabaseId
      ? initializeFirestore(
          app,
          { experimentalAutoDetectLongPolling: true },
          firestoreDatabaseId
        )
      : initializeFirestore(app, { experimentalAutoDetectLongPolling: true });
  } catch {
    return firestoreDatabaseId ? getFirestore(app, firestoreDatabaseId) : getFirestore(app);
  }
}

export const db = createSafeFirestore();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export interface FirebaseAuthDiagnostic {
  code: string;
  title: string;
  detail: string;
  actionHint: string;
  currentHost: string;
  projectId: string;
  consoleUrl?: string;
  canUseRedirect?: boolean;
  isTauriDesktop?: boolean;
}

export function describeFirebaseAuthError(err: unknown): FirebaseAuthDiagnostic {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? 'auth/unknown')
      : 'auth/unknown';
  const rawMessage = err instanceof Error ? err.message : String(err);
  const currentHost =
    typeof window !== 'undefined' ? window.location.hostname || window.location.origin : 'unknown';
  const projectId = firebaseConfig.projectId;
  const authSettingsUrl = `https://console.firebase.google.com/project/${projectId}/authentication/settings`;
  const providersUrl = `https://console.firebase.google.com/project/${projectId}/authentication/providers`;
  const isTauriHost = isTauriDesktopHost();

  if (code === 'auth/unauthorized-domain') {
    return {
      code,
      title: 'Domain Not Authorized for Google Sign-In',
      detail: isTauriHost
        ? `Google Sign-In inside the Windows desktop app runs on "${currentHost}", which Google blocks inside embedded WebViews.`
        : `Host "${currentHost}" is not in Firebase Auth's Authorized Domains list yet. No paid plan or extra API key is needed.`,
      actionHint: isTauriHost
        ? 'Use Email & Password Sign-In below (works natively inside the Windows desktop app once enabled in Firebase Console → Authentication → Sign-in method), OR open FAZER in Chrome/Edge.'
        : `Open Firebase Auth Settings → Authorized domains, add "${currentHost}", and retry — or use Email & Password Sign-In below.`,
      currentHost,
      projectId,
      consoleUrl: authSettingsUrl,
      isTauriDesktop: isTauriHost,
    };
  }

  if (code === 'auth/popup-blocked') {
    return {
      code,
      title: isTauriHost
        ? 'Desktop WebView Blocked the Google Sign-In Popup'
        : 'Sign-In Popup Was Blocked',
      detail: isTauriHost
        ? 'Windows WebView2 on tauri.localhost blocks Google OAuth popups and third-party redirect cookies.'
        : 'Your browser or embedded frame blocked the Google Sign-In popup window.',
      actionHint: isTauriHost
        ? 'Use Email & Password Sign-In below (zero popups — works directly inside the desktop app), or click "Open in Chrome / Edge".'
        : 'Open FAZER in a full browser tab, allow popups, or use Email & Password Sign-In below.',
      currentHost,
      projectId,
      consoleUrl: authSettingsUrl,
      canUseRedirect: !isTauriHost,
      isTauriDesktop: isTauriHost,
    };
  }

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return {
      code,
      title: 'Sign-In Window Closed Before Finishing',
      detail:
        'The Google Sign-In window closed before returning credentials. Inside an iframe or desktop WebView, third-party cookies often close the popup immediately.',
      actionHint:
        'Open FAZER in a full browser tab, or use Email & Password Sign-In below (never requires popups).',
      currentHost,
      projectId,
      consoleUrl: isTauriHost ? providersUrl : undefined,
      canUseRedirect: !isTauriHost,
    };
  }

  if (code === 'auth/operation-not-allowed') {
    return {
      code,
      title: 'Sign-In Provider Not Enabled in Firebase',
      detail: `This sign-in method is currently disabled in Firebase project ${projectId}.`,
      actionHint:
        'Open Firebase Console → Authentication → Sign-in method, enable Email/Password (and Google), click Save, and retry.',
      currentHost,
      projectId,
      consoleUrl: providersUrl,
    };
  }

  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return {
      code,
      title: 'Incorrect Email or Password',
      detail: 'No matching account was found with that email and password.',
      actionHint: 'Double-check your password, or switch to "Create Account" to register this email.',
      currentHost,
      projectId,
    };
  }

  if (code === 'auth/email-already-in-use') {
    return {
      code,
      title: 'Email Already Registered',
      detail: 'An account with this email already exists.',
      actionHint: 'Switch to "Sign In" with your existing password.',
      currentHost,
      projectId,
    };
  }

  if (code === 'auth/weak-password') {
    return {
      code,
      title: 'Password Too Short',
      detail: 'Firebase requires passwords to be at least 6 characters long.',
      actionHint: 'Enter a password of 6 or more characters and try again.',
      currentHost,
      projectId,
    };
  }

  if (code === 'auth/network-request-failed') {
    return {
      code,
      title: 'Network Error Reaching Firebase',
      detail:
        'Could not reach Firebase Authentication servers (offline or blocked by firewall/ad-blocker).',
      actionHint:
        'Check internet connectivity or temporarily pause strict tracker blockers for firebaseapp.com / googleapis.com.',
      currentHost,
      projectId,
    };
  }

  return {
    code,
    title: 'Firebase Sign-In Failed',
    detail: rawMessage || 'Unexpected authentication error.',
    actionHint:
      'Open Firebase Console → Authentication → Settings to check Authorized Domains, or enable Email/Password under Sign-in method.',
    currentHost,
    projectId,
    consoleUrl: authSettingsUrl,
    canUseRedirect: !isTauriHost,
  };
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export const GOOGLE_DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
] as const;

// Strictly in-memory Google Drive access token (never persisted to localStorage/sessionStorage)
let cachedDriveAccessToken: string | null = null;

auth.onAuthStateChanged((signedInUser) => {
  if (!signedInUser) {
    cachedDriveAccessToken = null;
  }
});

export function getDriveAccessToken(): string | null {
  return cachedDriveAccessToken;
}

export function clearDriveAccessToken(): void {
  cachedDriveAccessToken = null;
}

function buildGoogleProvider(loginHint?: string, includeDriveReadonly = false): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  if (includeDriveReadonly) {
    for (const scope of GOOGLE_DRIVE_SCOPES) {
      provider.addScope(scope);
    }
  }
  const params: Record<string, string> = { prompt: 'select_account' };
  if (loginHint && loginHint.trim()) {
    params.login_hint = loginHint.trim();
  }
  provider.setCustomParameters(params);
  return provider;
}

async function ensureAuthPersistence(): Promise<void> {
  try {
    await setPersistence(auth, browserLocalPersistence);
  } catch {
    try {
      await setPersistence(auth, browserSessionPersistence);
    } catch {
      try {
        await setPersistence(auth, inMemoryPersistence);
      } catch {
        // Ignore if persistence cannot be mutated
      }
    }
  }
}

export async function signInWithGoogle(loginHint?: string): Promise<UserCredential> {
  await ensureAuthPersistence();
  const result = await signInWithPopup(auth, buildGoogleProvider(loginHint, false));
  return result;
}

export async function signInWithGoogleDrive(
  loginHint?: string
): Promise<{ credential: UserCredential; accessToken: string }> {
  await ensureAuthPersistence();
  const result = await signInWithPopup(auth, buildGoogleProvider(loginHint, true));
  const oauthCred = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = oauthCred?.accessToken ?? null;
  if (!accessToken) {
    throw new Error('Google Drive access permission was not granted. Please retry and approve Drive read access.');
  }
  cachedDriveAccessToken = accessToken;
  return { credential: result, accessToken };
}

export async function signInWithGoogleRedirect(loginHint?: string): Promise<void> {
  await ensureAuthPersistence();
  await signInWithRedirect(auth, buildGoogleProvider(loginHint, false));
}

export async function signInWithEmail(email: string, password: string): Promise<UserCredential> {
  await ensureAuthPersistence();
  return signInWithEmailAndPassword(auth, email.trim(), password);
}

export async function signUpWithEmail(
  email: string,
  password: string,
  displayName?: string
): Promise<UserCredential> {
  await ensureAuthPersistence();
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const cleanName = (displayName || '').trim();
  if (cleanName) {
    try {
      await updateProfile(cred.user, { displayName: cleanName });
    } catch {
      // Non-fatal if displayName update fails
    }
  }
  return cred;
}

export async function resolveGoogleRedirectSignIn(): Promise<UserCredential | null> {
  try {
    return await getRedirectResult(auth);
  } catch {
    return null;
  }
}

export async function signOutUser() {
  cachedDriveAccessToken = null;
  return signOut(auth);
}

// Startup connectivity probe (verifies Firestore config is online)
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
