import { initializeApp, getApps } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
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
}

export function describeFirebaseAuthError(err: unknown): FirebaseAuthDiagnostic {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? 'auth/unknown')
      : 'auth/unknown';
  const rawMessage = err instanceof Error ? err.message : String(err);
  const currentHost = typeof window !== 'undefined' ? window.location.hostname || window.location.origin : 'unknown';
  const projectId = firebaseConfig.projectId;
  const authSettingsUrl = `https://console.firebase.google.com/project/${projectId}/authentication/settings`;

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
      title: 'Sign-In Popup Was Blocked',
      detail: 'Your browser or embedded frame blocked the Google Sign-In popup window.',
      actionHint: 'Allow popups for this site (or open the app in a full browser tab) and try again.',
      currentHost,
      projectId,
    };
  }

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return {
      code,
      title: 'Sign-In Window Closed Before Finishing',
      detail: 'The Google Sign-In window closed before returning credentials. If the popup flashed and closed immediately, third-party cookies or an iframe sandbox may be blocking it.',
      actionHint: 'Try opening the app in a standalone tab or allowing third-party sign-in cookies, then retry.',
      currentHost,
      projectId,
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
      detail: 'Could not reach Firebase Authentication servers (offline or blocked by firewall/ad-blocker).',
      actionHint: 'Check internet connectivity or temporarily pause strict tracker blockers for firebaseapp.com / googleapis.com.',
      currentHost,
      projectId,
    };
  }

  return {
    code,
    title: 'Firebase Sign-In Failed',
    detail: rawMessage || 'Unexpected authentication error.',
    actionHint: 'No paid subscription is needed — check popup permissions or authorized domains in Firebase Console.',
    currentHost,
    projectId,
    consoleUrl: authSettingsUrl,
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

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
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
