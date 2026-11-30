import React, { useState, useEffect } from 'react';
import {
  X,
  PenTool,
  BookOpen,
  CheckCircle2,
  Loader2,
  Copy,
  Check,
  AlertTriangle,
  Mail,
  Lock,
  Camera,
  Trash2,
} from 'lucide-react';
import {
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  User as FirebaseUser,
} from 'firebase/auth';
import { auth, googleProvider, formatGoogleAuthError } from '../firebase';
import { AppUser, UserRole } from '../types';
import {
  saveUserProfile,
  ensureAuthorDocOnLogin,
  uploadAuthorAvatar,
} from '../utils/firestoreService';
import { resizeAvatarImage } from '../utils/imageResize';
import { AuthorAvatar } from './AuthorAvatar';

export const PENDING_AUTH_DRAFT_KEY = 'ketab_pending_profile_draft';

export interface PendingProfileDraft {
  name: string;
  role: UserRole;
  hasPreviousBooks: boolean;
  previousBooksNote: string;
  bio: string;
}

interface AuthModalProps {
  isOpen: boolean;
  initialRole?: UserRole | null;
  firebaseUser: FirebaseUser | null;
  externalError?: string | null;
  onEnterAsReader?: () => void;
  onClose: () => void;
  onSuccess: (user: AppUser) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  initialRole = null,
  firebaseUser,
  externalError = null,
  onEnterAsReader,
  onClose,
  onSuccess,
}) => {
  const [selectedRole, setSelectedRole] = useState<UserRole | null>(initialRole);
  const [authUser, setAuthUser] = useState<FirebaseUser | null>(firebaseUser);

  const [name, setName] = useState('');
  const [avatarBlob, setAvatarBlob] = useState<Blob | null>(null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState('');
  const [processingAvatar, setProcessingAvatar] = useState(false);
  const [hasPreviousBooks, setHasPreviousBooks] = useState<boolean>(false);
  const [previousBooksNote, setPreviousBooksNote] = useState('');
  const [bio, setBio] = useState('');

  // Email / Password Fallback State
  const [showEmailAuth, setShowEmailAuth] = useState(false);
  const [emailMode, setEmailMode] = useState<'register' | 'login'>('register');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unauthorizedHost, setUnauthorizedHost] = useState<string | null>(null);
  const [copiedHost, setCopiedHost] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setSelectedRole(initialRole);
      setAuthUser(firebaseUser);
      setName(firebaseUser?.displayName || '');
      setAvatarBlob(null);
      setAvatarPreviewUrl('');
      setProcessingAvatar(false);
      setHasPreviousBooks(false);
      setPreviousBooksNote('');
      setBio('');
      setShowEmailAuth(false);
      setEmailMode('register');
      setEmailInput('');
      setPasswordInput('');
      setError(externalError || null);
      setUnauthorizedHost(null);
      setCopiedHost(false);
    }
  }, [isOpen, initialRole, firebaseUser, externalError]);

  if (!isOpen) return null;

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('يرجى اختيار ملف صورة صالح (JPG / PNG / WebP).');
      return;
    }

    setError(null);
    setProcessingAvatar(true);
    try {
      const { blob, dataUrl } = await resizeAvatarImage(file, 240);
      setAvatarBlob(blob);
      setAvatarPreviewUrl(dataUrl);
    } catch {
      setError('تعذر معالجة الصورة المختارة. جرّب صورة أخرى.');
    } finally {
      setProcessingAvatar(false);
    }
  };

  const handleChooseReader = () => {
    onEnterAsReader?.();
    onClose();
  };

  /**
   * Primary Google sign-in via signInWithPopup (works cleanly without cross-origin redirect cookie blocking).
   * If blocked on mobile, automatically opens the Email & Password fallback panel.
   */
  const handleGooglePopupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const role: UserRole = selectedRole || 'author';

    const cleanName = name.trim();
    if (cleanName.length < 2) {
      setError('يرجى كتابة الاسم (حرفين على الأقل).');
      return;
    }

    setError(null);
    setUnauthorizedHost(null);
    setLoading(true);

    try {
      let activeUser = authUser || auth.currentUser;
      if (!activeUser) {
        const cred = await signInWithPopup(auth, googleProvider);
        activeUser = cred.user;
        console.info('[Auth] signInWithPopup succeeded:', activeUser.uid);
      }

      let resolvedAvatarUrl = activeUser.photoURL || '';
      if (avatarBlob && avatarPreviewUrl) {
        resolvedAvatarUrl = await uploadAuthorAvatar(activeUser.uid, avatarBlob, avatarPreviewUrl);
      }

      const saved = await saveUserProfile({
        uid: activeUser.uid,
        name: cleanName,
        email: activeUser.email || '',
        photoUrl: activeUser.photoURL || '',
        avatarUrl: resolvedAvatarUrl,
        role,
        hasPreviousBooks: role === 'author' ? hasPreviousBooks : false,
        previousBooksNote: role === 'author' && hasPreviousBooks ? previousBooksNote : '',
        bio: role === 'author' ? bio : '',
      });
      onSuccess(saved);
      onClose();
    } catch (err) {
      console.error('[Auth] signInWithPopup error:', err);
      const parsed = formatGoogleAuthError(err);
      setError(parsed.message);
      setUnauthorizedHost(parsed.unauthorizedHost || null);
      if (
        parsed.code === 'auth/popup-blocked' ||
        parsed.code === 'auth/popup-closed-by-user' ||
        parsed.code === 'auth/unauthorized-domain' ||
        parsed.code === 'auth/cancelled-popup-request'
      ) {
        setShowEmailAuth(true);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleQuickGooglePopup = async () => {
    setError(null);
    setUnauthorizedHost(null);
    setLoading(true);
    try {
      let activeUser = authUser || auth.currentUser;
      if (!activeUser) {
        const cred = await signInWithPopup(auth, googleProvider);
        activeUser = cred.user;
        console.info('[Auth] quick signInWithPopup succeeded:', activeUser.uid);
      }
      const ensured = await ensureAuthorDocOnLogin(activeUser);
      onSuccess(ensured);
      onClose();
    } catch (err) {
      console.error('[Auth] quick signInWithPopup error:', err);
      const parsed = formatGoogleAuthError(err);
      setError(parsed.message);
      setUnauthorizedHost(parsed.unauthorizedHost || null);
      setShowEmailAuth(true);
    } finally {
      setLoading(false);
    }
  };

  /**
   * Alternative Email & Password Authentication (createUserWithEmailAndPassword / signInWithEmailAndPassword)
   * Bypasses Google popup / third-party cookie restrictions on mobile browsers completely.
   */
  const handleEmailPasswordAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = emailInput.trim().toLowerCase();
    const cleanPassword = passwordInput;
    const role: UserRole = selectedRole || 'author';

    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('يرجى إدخال بريد إلكتروني صحيح.');
      return;
    }
    if (cleanPassword.length < 6) {
      setError('كلمة المرور يجب أن تكون 6 أحرف على الأقل.');
      return;
    }

    if (emailMode === 'register' && name.trim().length < 2) {
      setError('يرجى كتابة الاسم (حرفين على الأقل) لإنشاء الحساب.');
      return;
    }

    setError(null);
    setUnauthorizedHost(null);
    setLoading(true);

    try {
      if (emailMode === 'register') {
        const cleanName = name.trim().slice(0, 80);
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, cleanPassword);
        await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
        console.info('[Auth] createUserWithEmailAndPassword succeeded:', cred.user.uid);

        let resolvedAvatarUrl = cred.user.photoURL || '';
        if (avatarBlob && avatarPreviewUrl) {
          resolvedAvatarUrl = await uploadAuthorAvatar(cred.user.uid, avatarBlob, avatarPreviewUrl);
        }

        const saved = await saveUserProfile({
          uid: cred.user.uid,
          name: cleanName,
          email: cred.user.email || cleanEmail,
          photoUrl: cred.user.photoURL || '',
          avatarUrl: resolvedAvatarUrl,
          role,
          hasPreviousBooks: role === 'author' ? hasPreviousBooks : false,
          previousBooksNote: role === 'author' && hasPreviousBooks ? previousBooksNote : '',
          bio: role === 'author' ? bio : '',
        });
        onSuccess(saved);
        onClose();
      } else {
        const cred = await signInWithEmailAndPassword(auth, cleanEmail, cleanPassword);
        console.info('[Auth] signInWithEmailAndPassword succeeded:', cred.user.uid);

        let uploadedAvatarUrl = '';
        if (avatarBlob && avatarPreviewUrl) {
          uploadedAvatarUrl = await uploadAuthorAvatar(cred.user.uid, avatarBlob, avatarPreviewUrl);
        }

        const ensured = await ensureAuthorDocOnLogin(
          cred.user,
          name.trim().length >= 2
            ? {
                name: name.trim(),
                role,
                ...(uploadedAvatarUrl ? { avatarUrl: uploadedAvatarUrl } : {}),
                hasPreviousBooks: role === 'author' ? hasPreviousBooks : false,
                previousBooksNote: role === 'author' && hasPreviousBooks ? previousBooksNote : '',
                bio: role === 'author' ? bio : '',
              }
            : null
        );
        onSuccess(ensured);
        onClose();
      }
    } catch (err) {
      console.error('[Auth] Email/Password auth error:', err);
      const parsed = formatGoogleAuthError(err);
      setError(parsed.message);
    } finally {
      setLoading(false);
    }
  };

  const copyHost = () => {
    if (!unauthorizedHost || !navigator.clipboard) return;
    navigator.clipboard
      .writeText(unauthorizedHost)
      .then(() => {
        setCopiedHost(true);
        setTimeout(() => setCopiedHost(false), 2500);
      })
      .catch(() => {});
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-[#070B17] border border-[#D4AF37]/50 text-white p-6 shadow-2xl space-y-5 my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-black text-[#F3E5AB]">
              {!selectedRole
                ? 'هل أنت كاتب أم قارئ؟'
                : selectedRole === 'author'
                ? 'بيانات تسجيل الكاتب / المؤلف'
                : 'تسجيل الدخول لكتابة تعليق'}
            </h2>
            <p className="text-xs text-slate-300 mt-1">
              {!selectedRole
                ? 'اختر صفتك — القارئ يدخل فوراً، والكاتب يسجل عبر Google Popup أو بالإيميل وكلمة المرور.'
                : selectedRole === 'author'
                ? 'أدخل بياناتك ثم سجل بحساب Google (Popup) أو بالإيميل وكلمة المرور.'
                : 'سجّل اسمك وتابع عبر Google أو بالإيميل للمشاركة بالتعليقات والتقييمات.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-[#0B1633] text-slate-300 hover:text-white cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step 1: Role Chooser */}
        {!selectedRole ? (
          <div className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setUnauthorizedHost(null);
                  setSelectedRole('author');
                }}
                className="rounded-2xl bg-[#0B1633] hover:bg-[#10204A] border-2 border-[#D4AF37]/70 hover:border-[#D4AF37] p-5 text-right space-y-2.5 transition-all cursor-pointer"
              >
                <div className="w-11 h-11 rounded-xl bg-[#D4AF37]/20 border border-[#D4AF37]/60 flex items-center justify-center text-[#F3E5AB]">
                  <PenTool className="w-5 h-5" />
                </div>
                <div className="text-base font-black text-[#F3E5AB]">أنا كاتب / مؤلف</div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  تسجيل بيانات الكاتب عبر Google (Popup) أو بالإيميل وكلمة المرور لرفع كتبك.
                </p>
              </button>

              <button
                type="button"
                onClick={handleChooseReader}
                className="rounded-2xl bg-[#0B1633] hover:bg-[#10204A] border-2 border-slate-700 hover:border-[#D4AF37] p-5 text-right space-y-2.5 transition-all cursor-pointer"
              >
                <div className="w-11 h-11 rounded-xl bg-slate-800 border border-slate-600 flex items-center justify-center text-slate-100">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div className="text-base font-black text-white">أنا قارئ</div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  دخول مباشر للمعرض لقراءة جميع الكتب المنشورة بدون تسجيل دخول.
                </p>
              </button>
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={handleQuickGooglePopup}
              className="w-full py-2.5 rounded-xl bg-[#0B1633] border border-slate-700 hover:border-[#D4AF37]/60 text-xs font-bold text-slate-200 cursor-pointer flex items-center justify-center gap-2"
            >
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D4AF37]" />}
              <span>لدي حساب كاتب بالفعل — دخول سريع عبر Google (Popup)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectedRole('author');
                setShowEmailAuth(true);
                setEmailMode('login');
              }}
              className="w-full py-2.5 rounded-xl bg-[#0B1633] border border-emerald-500/40 hover:border-emerald-400 text-xs font-bold text-emerald-300 cursor-pointer flex items-center justify-center gap-2"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>دخول / إنشاء حساب بالإيميل وكلمة المرور (بديل الموبايل)</span>
            </button>
          </div>
        ) : (
          /* Step 2: Author/Reader Form + Google Popup + Email/Password Fallback */
          <div className="space-y-4">
            <form onSubmit={handleGooglePopupSubmit} className="space-y-4">
              {/* صورة الملف الشخصي فوق الاسم مع Preview دائري وزرار اختر صورة */}
              <div className="rounded-xl bg-[#0B1633]/80 border border-slate-800 p-3.5 space-y-2.5">
                <label className="text-xs font-bold text-[#F3E5AB] block">
                  صورة الملف الشخصي
                </label>
                <div className="flex items-center gap-4">
                  <AuthorAvatar
                    name={name || authUser?.displayName || 'م'}
                    avatarUrl={avatarPreviewUrl || authUser?.photoURL || ''}
                    sizeClass="w-16 h-16"
                    textSizeClass="text-2xl"
                  />

                  <div className="flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="px-3.5 py-2 rounded-xl bg-[#070B17] border border-[#D4AF37]/60 hover:border-[#D4AF37] text-[#F3E5AB] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer">
                        {processingAvatar ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D4AF37]" />
                        ) : (
                          <Camera className="w-3.5 h-3.5 text-[#D4AF37]" />
                        )}
                        <span>{processingAvatar ? 'جاري التجهيز...' : 'اختر صورة'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleAvatarSelected}
                          className="hidden"
                        />
                      </label>

                      {avatarPreviewUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setAvatarBlob(null);
                            setAvatarPreviewUrl('');
                          }}
                          className="px-2.5 py-2 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>إزالة</span>
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400">
                      اختياري — إذا لم تختر صورة سيظهر أول حرف من اسمك داخل دائرة ملونة.
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-300 block">
                  {selectedRole === 'author' ? 'اسم الكاتب / المؤلف' : 'اسم القارئ'}
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="اكتب الاسم كما سيظهر في المعرض"
                  className="w-full rounded-xl bg-[#0B1633] border border-slate-700 focus:border-[#D4AF37] px-3.5 py-2.5 text-sm text-white outline-none"
                />
              </div>

              {selectedRole === 'author' && (
                <>
                  <div className="rounded-xl bg-[#0B1633]/80 border border-slate-800 p-3.5 space-y-2.5">
                    <label className="text-xs font-bold text-[#F3E5AB] block">
                      هل ألّفت كتباً سابقة؟
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setHasPreviousBooks(true)}
                        className={`py-2 px-3 rounded-xl border text-xs font-bold cursor-pointer ${
                          hasPreviousBooks
                            ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#F3E5AB]'
                            : 'bg-[#070B17] border-slate-700 text-slate-300'
                        }`}
                      >
                        نعم، ألّفت كتباً سابقة
                      </button>
                      <button
                        type="button"
                        onClick={() => setHasPreviousBooks(false)}
                        className={`py-2 px-3 rounded-xl border text-xs font-bold cursor-pointer ${
                          !hasPreviousBooks
                            ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#F3E5AB]'
                            : 'bg-[#070B17] border-slate-700 text-slate-300'
                        }`}
                      >
                        لا، هذا أول كتاب لي
                      </button>
                    </div>

                    {hasPreviousBooks && (
                      <div className="pt-1 space-y-1">
                        <label className="text-[11px] text-slate-300 block">
                          اذكر أسماء أو نبذة عن كتبك السابقة
                        </label>
                        <input
                          type="text"
                          maxLength={500}
                          value={previousBooksNote}
                          onChange={(e) => setPreviousBooksNote(e.target.value)}
                          placeholder="مثال: كتاب كذا، رواية كذا..."
                          className="w-full rounded-lg bg-[#070B17] border border-slate-700 focus:border-[#D4AF37] px-3 py-2 text-xs text-white outline-none"
                        />
                      </div>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-300 block">
                      نبذة تعريفية عن الكاتب (اختياري)
                    </label>
                    <textarea
                      rows={2}
                      maxLength={500}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder="اكتب سطراً تعريفياً يظهر في ملفك الشخصي"
                      className="w-full rounded-xl bg-[#0B1633] border border-slate-700 focus:border-[#D4AF37] px-3.5 py-2 text-sm text-white outline-none resize-none"
                    />
                  </div>
                </>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-[#D4AF37] via-[#E8C864] to-[#C89B2B] text-[#05070E] font-black text-sm hover:brightness-105 disabled:opacity-60 cursor-pointer flex items-center justify-center gap-2"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span>
                  {authUser ? 'حفظ ودخول المعرض' : 'المتابعة بحساب Google (Popup)'}
                </span>
              </button>
            </form>

            {/* Alternative Email & Password Auth (always accessible, auto-opened if popup is blocked) */}
            {!authUser && (
              <div className="border-t border-slate-800 pt-3 space-y-3">
                <button
                  type="button"
                  onClick={() => setShowEmailAuth((v) => !v)}
                  className="w-full py-2.5 px-3 rounded-xl bg-[#0B1633] border border-emerald-500/50 hover:border-emerald-400 text-emerald-300 text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Mail className="w-4 h-4" />
                  <span>
                    {showEmailAuth
                      ? 'إخفاء نموذج الإيميل وكلمة المرور'
                      : 'بديل الموبايل: الدخول بالإيميل وكلمة المرور'}
                  </span>
                </button>

                {showEmailAuth && (
                  <form
                    onSubmit={handleEmailPasswordAuth}
                    className="rounded-xl bg-[#0B1633]/90 border border-emerald-500/40 p-4 space-y-3"
                  >
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setEmailMode('register')}
                        className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                          emailMode === 'register'
                            ? 'bg-emerald-500 text-[#05070E]'
                            : 'bg-[#070B17] text-slate-300 border border-slate-700'
                        }`}
                      >
                        إنشاء حساب جديد
                      </button>
                      <button
                        type="button"
                        onClick={() => setEmailMode('login')}
                        className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                          emailMode === 'login'
                            ? 'bg-emerald-500 text-[#05070E]'
                            : 'bg-[#070B17] text-slate-300 border border-slate-700'
                        }`}
                      >
                        لدي حساب بالإيميل
                      </button>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-300 block">
                        البريد الإلكتروني
                      </label>
                      <input
                        type="email"
                        dir="ltr"
                        required
                        value={emailInput}
                        onChange={(e) => setEmailInput(e.target.value)}
                        placeholder="author@example.com"
                        className="w-full rounded-lg bg-[#070B17] border border-slate-700 focus:border-emerald-400 px-3 py-2 text-xs text-white outline-none"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-300 block">
                        كلمة المرور (6 أحرف على الأقل)
                      </label>
                      <div className="relative">
                        <Lock className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="password"
                          dir="ltr"
                          required
                          minLength={6}
                          value={passwordInput}
                          onChange={(e) => setPasswordInput(e.target.value)}
                          placeholder="••••••••"
                          className="w-full rounded-lg bg-[#070B17] border border-slate-700 focus:border-emerald-400 pr-9 pl-3 py-2 text-xs text-white outline-none"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#05070E] font-black text-xs cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
                    >
                      {loading ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Mail className="w-4 h-4" />
                      )}
                      <span>
                        {emailMode === 'register'
                          ? 'إنشاء الحساب وحفظ بيانات الكاتب'
                          : 'تسجيل الدخول بالإيميل وكلمة المرور'}
                      </span>
                    </button>
                  </form>
                )}

                <div className="flex items-center justify-between gap-2 text-xs pt-1">
                  <button
                    type="button"
                    onClick={handleChooseReader}
                    className="text-emerald-300 hover:underline font-bold cursor-pointer"
                  >
                    دخول كقارئ بدون تسجيل
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedRole(null)}
                    className="text-slate-400 hover:text-[#F3E5AB] cursor-pointer"
                  >
                    رجوع
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-rose-950/70 border border-rose-500/70 p-3.5 text-xs text-rose-100 font-semibold space-y-2">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{error}</span>
            </div>

            {unauthorizedHost && (
              <div className="flex items-center justify-between gap-2 bg-black/40 rounded-lg px-3 py-2 border border-rose-400/40">
                <code className="text-[11px] text-[#F3E5AB] select-all" dir="ltr">
                  {unauthorizedHost}
                </code>
                <button
                  type="button"
                  onClick={copyHost}
                  className="px-2.5 py-1 rounded bg-[#D4AF37] text-[#05070E] font-black text-[11px] flex items-center gap-1 cursor-pointer shrink-0"
                >
                  {copiedHost ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedHost ? 'تم النسخ' : 'نسخ النطاق'}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
