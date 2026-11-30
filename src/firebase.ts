import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  setPersistence,
  browserLocalPersistence,
} from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
setPersistence(auth, browserLocalPersistence).catch((err) => {
  console.warn('[Auth] Failed to set browserLocalPersistence:', err);
});
export const storage = getStorage(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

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

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

export function formatGoogleAuthError(err: unknown): {
  code: string;
  message: string;
  unauthorizedHost?: string;
} {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const msg = err instanceof Error ? err.message : String(err || '');

  if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    return {
      code: 'auth/unauthorized-domain',
      unauthorizedHost: host,
      message: `النطاق الحالي (${host}) غير مصرح به في Firebase Auth. افتح Firebase Console للمشروع (${firebaseConfig.projectId}) ← Authentication ← Settings ← Authorized domains وأضف «${host}».`,
    };
  }
  if (code === 'auth/popup-closed-by-user' || msg.includes('popup-closed')) {
    return {
      code: 'auth/popup-closed-by-user',
      message: 'تم إغلاق نافذة تسجيل الدخول قبل إتمامها. حاول مرة أخرى أو استخدم تسجيل الدخول عبر إعادة التوجيه.',
    };
  }
  if (code === 'auth/popup-blocked' || msg.includes('popup-blocked')) {
    return {
      code: 'auth/popup-blocked',
      message: 'المتصفح منع النافذة المنبثقة. اضغط على «تسجيل الدخول عبر إعادة التوجيه (مناسب للهاتف)».',
    };
  }
  if (code === 'auth/operation-not-allowed') {
    return {
      code: 'auth/operation-not-allowed',
      message: 'تسجيل الدخول عبر Google غير مفعّل في Firebase Console ← Authentication ← Sign-in method.',
    };
  }
  return {
    code,
    message: code
      ? `تعذر تسجيل الدخول عبر Google (${code}). يرجى المحاولة مرة أخرى.`
      : 'تعذر تسجيل الدخول عبر Google. يرجى المحاولة مرة أخرى.',
  };
}

