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
} from 'lucide-react';
import { signInWithRedirect, User as FirebaseUser } from 'firebase/auth';
import { auth, googleProvider, formatGoogleAuthError } from '../firebase';
import { AppUser, UserRole } from '../types';
import { saveUserProfile, ensureAuthorDocOnLogin } from '../utils/firestoreService';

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
  const [hasPreviousBooks, setHasPreviousBooks] = useState<boolean>(false);
  const [previousBooksNote, setPreviousBooksNote] = useState('');
  const [bio, setBio] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unauthorizedHost, setUnauthorizedHost] = useState<string | null>(null);
  const [copiedHost, setCopiedHost] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setSelectedRole(initialRole);
      setAuthUser(firebaseUser);
      setName(firebaseUser?.displayName || '');
      setHasPreviousBooks(false);
      setPreviousBooksNote('');
      setBio('');
      setError(externalError || null);
      setUnauthorizedHost(null);
      setCopiedHost(false);
    }
  }, [isOpen, initialRole, firebaseUser, externalError]);

  if (!isOpen) return null;

  const saveDraftToSession = (role: UserRole) => {
    try {
      const draft: PendingProfileDraft = {
        name: name.trim(),
        role,
        hasPreviousBooks: role === 'author' ? hasPreviousBooks : false,
        previousBooksNote: role === 'author' && hasPreviousBooks ? previousBooksNote : '',
        bio: role === 'author' ? bio : '',
      };
      sessionStorage.setItem(PENDING_AUTH_DRAFT_KEY, JSON.stringify(draft));
    } catch {
      // ignore storage errors
    }
  };

  const clearDraft = () => {
    try {
      sessionStorage.removeItem(PENDING_AUTH_DRAFT_KEY);
    } catch {
      // ignore
    }
  };

  const handleChooseReader = () => {
    clearDraft();
    onEnterAsReader?.();
    onClose();
  };

  const handleSaveProfileOrRedirect = async (e: React.FormEvent) => {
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
      const activeUser = authUser || auth.currentUser;
      if (!activeUser) {
        saveDraftToSession(role);
        await signInWithRedirect(auth, googleProvider);
        return;
      }

      const saved = await saveUserProfile({
        uid: activeUser.uid,
        name: cleanName,
        email: activeUser.email || '',
        photoUrl: activeUser.photoURL || '',
        role,
        hasPreviousBooks: role === 'author' ? hasPreviousBooks : false,
        previousBooksNote: role === 'author' && hasPreviousBooks ? previousBooksNote : '',
        bio: role === 'author' ? bio : '',
      });
      clearDraft();
      onSuccess(saved);
      onClose();
    } catch (err) {
      const parsed = formatGoogleAuthError(err);
      setError(parsed.message);
      setUnauthorizedHost(parsed.unauthorizedHost || null);
      setLoading(false);
    }
  };

  const handleQuickRedirectLogin = async () => {
    setError(null);
    setUnauthorizedHost(null);
    setLoading(true);
    try {
      const activeUser = authUser || auth.currentUser;
      if (activeUser) {
        const ensured = await ensureAuthorDocOnLogin(activeUser);
        clearDraft();
        onSuccess(ensured);
        onClose();
        return;
      }
      clearDraft();
      await signInWithRedirect(auth, googleProvider);
    } catch (err) {
      const parsed = formatGoogleAuthError(err);
      setError(parsed.message);
      setUnauthorizedHost(parsed.unauthorizedHost || null);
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
                ? 'اختر صفتك — القارئ يدخل فوراً بدون Google، والكاتب يسجل عبر Google Redirect.'
                : selectedRole === 'author'
                ? 'أدخل بياناتك ككاتب ثم اضغط المتابعة بحساب Google (إعادة التوجيه).'
                : 'سجّل اسمك وتابع بحساب Google للمشاركة بالتعليقات والتقييمات.'}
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

        {/* Step 1: Role Chooser — "أنا قارئ" enters directly without Google; "أنا كاتب" opens registration form + Redirect */}
        {!selectedRole ? (
          <div className="space-y-4">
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
                  إدخال بيانات الكاتب والتسجيل عبر Google Redirect لرفع كتبك ومتابعة الآراء.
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
                  دخول مباشر للمعرض لقراءة جميع الكتب المنشورة بدون تسجيل دخول في Google.
                </p>
              </button>
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={handleQuickRedirectLogin}
              className="w-full py-2.5 rounded-xl bg-[#0B1633] border border-slate-700 hover:border-[#D4AF37]/60 text-xs font-bold text-slate-200 cursor-pointer flex items-center justify-center gap-2"
            >
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D4AF37]" />}
              <span>لدي حساب كاتب بالفعل — تسجيل الدخول بحساب Google</span>
            </button>
          </div>
        ) : (
          /* Step 2: Author Registration Form + Google Redirect */
          <form onSubmit={handleSaveProfileOrRedirect} className="space-y-4">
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
                {authUser ? 'حفظ ودخول المعرض' : 'المتابعة بحساب Google (إعادة التوجيه)'}
              </span>
            </button>

            {!authUser && (
              <div className="flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={handleChooseReader}
                  className="text-emerald-300 hover:underline font-bold cursor-pointer"
                >
                  دخول كقارئ بدون Google
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedRole(null)}
                  className="text-slate-400 hover:text-[#F3E5AB] cursor-pointer"
                >
                  رجوع
                </button>
              </div>
            )}
          </form>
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
