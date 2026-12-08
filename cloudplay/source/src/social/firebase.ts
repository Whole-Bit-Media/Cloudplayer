import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  UserCredential,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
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
  const isTauriHost =
    currentHost === 'tauri.localhost' ||
    (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window);

  if (code === 'auth/unauthorized-domain') {
    return {
      code,
      title: 'Domain Not Authorized for Firebase Sign-In',
      detail: `Host "${currentHost}" is not in Firebase Auth's Authorized Domains list yet. No paid plan or extra API key is needed (free Spark tier is already active).`,
      actionHint: `Open Firebase Auth Settings and add "${currentHost}" under Authorized domains, then click Retry.`,
      currentHost,
      projectId,
      consoleUrl: authSettingsUrl,
    };
  }

  if (code === 'auth/popup-blocked') {
    return {
      code,
      title: isTauriHost
        ? 'Desktop WebView Blocked the Sign-In Popup'
        : 'Sign-In Popup Was Blocked',
      detail: isTauriHost
        ? 'Windows WebView2 on tauri.localhost blocks popup windows by default unless redirect sign-in is used or the updated desktop build (--disable-popup-blocking) is installed.'
        : 'Your browser or embedded frame blocked the Google Sign-In popup window.',
      actionHint: isTauriHost
        ? 'Click "Use Redirect Sign-In" below (no popup needed). Also ensure "tauri.localhost" is listed in Firebase Authorized Domains.'
        : 'Allow popups for this site, open in a full browser tab, or use Redirect Sign-In below.',
      currentHost,
      projectId,
      consoleUrl: authSettingsUrl,
      canUseRedirect: true,
    };
  }

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return {
      code,
      title: 'Sign-In Window Closed Before Finishing',
      detail:
        'The Google Sign-In window closed before returning credentials. If the popup flashed and closed immediately, third-party cookies or WebView popup sandboxing may be blocking it.',
      actionHint:
        'Retry popup sign-in or click "Use Redirect Sign-In" below for full-window authentication.',
      currentHost,
      projectId,
      consoleUrl: isTauriHost ? authSettingsUrl : undefined,
      canUseRedirect: true,
    };
  }

  if (code === 'auth/operation-not-allowed') {
    return {
      code,
      title: 'Google Sign-In Provider Not Enabled',
      detail: `Google Sign-In is disabled in Firebase project ${projectId}.`,
      actionHint: 'Enable the Google provider under Firebase Authentication → Sign-in method.',
      currentHost,
      projectId,
      consoleUrl: `https://console.firebase.google.com/project/${projectId}/authentication/providers`,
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
      'No paid subscription is needed — check authorized domains in Firebase Console or try Redirect Sign-In.',
    currentHost,
    projectId,
    consoleUrl: authSettingsUrl,
    canUseRedirect: true,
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

function buildGoogleProvider(loginHint?: string): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  const params: Record<string, string> = { prompt: 'select_account' };
  if (loginHint && loginHint.trim()) {
    params.login_hint = loginHint.trim();
  }
  provider.setCustomParameters(params);
  return provider;
}

export async function signInWithGoogle(loginHint?: string): Promise<UserCredential> {
  return signInWithPopup(auth, buildGoogleProvider(loginHint));
}

export async function signInWithGoogleRedirect(loginHint?: string): Promise<void> {
  await signInWithRedirect(auth, buildGoogleProvider(loginHint));
}

export async function resolveGoogleRedirectSignIn(): Promise<UserCredential | null> {
  try {
    return await getRedirectResult(auth);
  } catch {
    return null;
  }
}

export async function signOutUser() {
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
