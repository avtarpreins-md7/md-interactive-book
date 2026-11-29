import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  BookOpen,
  Plus,
  User,
  PenTool,
  Search,
  Globe,
  Lock,
  Loader2,
  ArrowLeft,
  Upload,
  Sparkles,
  ArrowRight,
  Trash2,
} from 'lucide-react';
import {
  onAuthStateChanged,
  signOut,
  getRedirectResult,
  User as FirebaseUser,
} from 'firebase/auth';
import { auth, formatGoogleAuthError } from './firebase';
import { AppUser, BookSummary, BookVisibility, UserRole } from './types';
import {
  getUserProfile,
  saveUserProfile,
  fetchVisibleBooks,
  updateBookPrivacy,
  deleteBookCompletely,
} from './utils/firestoreService';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import {
  AuthModal,
  PENDING_AUTH_DRAFT_KEY,
  PendingProfileDraft,
} from './components/AuthModal';
import { UploadEpubModal, UploadModalStartMode } from './components/UploadEpubModal';
import { BookDetailsAndReader } from './components/BookDetailsAndReader';
import { AuthorProfileView } from './components/AuthorProfileView';

type ActiveView =
  | { type: 'catalog' }
  | { type: 'publisher' }
  | { type: 'book'; bookId: string }
  | { type: 'profile' };

function ExhibitionApp() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);

  const [enteredAsGuestReader, setEnteredAsGuestReader] = useState(false);

  const [books, setBooks] = useState<BookSummary[]>([]);
  const [loadingBooks, setLoadingBooks] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  const [view, setView] = useState<ActiveView>({ type: 'catalog' });
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authInitialRole, setAuthInitialRole] = useState<UserRole | null>(null);

  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadInitialMode, setUploadInitialMode] = useState<UploadModalStartMode>('choose');
  const [redirectAuthError, setRedirectAuthError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 4000);
  }, []);

  const openUploadModal = useCallback((mode: UploadModalStartMode = 'choose') => {
    setUploadInitialMode(mode);
    setShowUploadModal(true);
  }, []);

  const refreshBooks = useCallback(async (profile: AppUser | null) => {
    setLoadingBooks(true);
    try {
      const list = await fetchVisibleBooks(profile);
      setBooks(list);
    } catch {
      setBooks([]);
    } finally {
      setLoadingBooks(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    const initAuth = async () => {
      try {
        const redir = await getRedirectResult(auth);
        if (redir?.user && active) {
          setFirebaseUser(redir.user);
        }
      } catch (err) {
        if (active) {
          const parsed = formatGoogleAuthError(err);
          setRedirectAuthError(parsed.message);
          setAuthInitialRole('author');
          setShowAuthModal(true);
        }
      }
    };

    initAuth();

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;
      setFirebaseUser(fbUser);
      if (fbUser) {
        try {
          let profile = await getUserProfile(fbUser.uid);

          // Save pending author registration draft after returning from Google signInWithRedirect
          const rawDraft = sessionStorage.getItem(PENDING_AUTH_DRAFT_KEY);
          if (rawDraft) {
            sessionStorage.removeItem(PENDING_AUTH_DRAFT_KEY);
            try {
              const draft = JSON.parse(rawDraft) as PendingProfileDraft;
              if (draft && draft.name && draft.name.trim().length >= 2) {
                profile = await saveUserProfile({
                  uid: fbUser.uid,
                  name: draft.name,
                  email: fbUser.email || '',
                  role: draft.role === 'author' ? 'author' : 'reader',
                  hasPreviousBooks: Boolean(draft.hasPreviousBooks),
                  previousBooksNote: draft.previousBooksNote || '',
                  bio: draft.bio || '',
                });
                setEnteredAsGuestReader(true);
                if (profile.role === 'author') {
                  setView({ type: 'profile' });
                }
              }
            } catch {
              // fallback to normal profile flow
            }
          }

          setCurrentUser(profile);
          if (!profile) {
            setAuthInitialRole('author');
            setShowAuthModal(true);
          }
          await refreshBooks(profile);
        } catch {
          setCurrentUser(null);
          await refreshBooks(null);
        }
      } else {
        setCurrentUser(null);
        await refreshBooks(null);
      }
      if (active) setAuthReady(true);
    });

    return () => {
      active = false;
      unsub();
    };
  }, [refreshBooks]);

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return books;
    return books.filter(
      (b) =>
        b.title.toLowerCase().includes(q) ||
        b.authorName.toLowerCase().includes(q) ||
        b.description.toLowerCase().includes(q)
    );
  }, [books, searchQuery]);

  const myBooks = useMemo(() => {
    if (!currentUser) return [];
    return books.filter((b) => b.authorId === currentUser.uid);
  }, [books, currentUser]);

  const handleAuthSuccess = (user: AppUser) => {
    setCurrentUser(user);
    setEnteredAsGuestReader(true);
    refreshBooks(user);
    if (user.role === 'author') {
      setView({ type: 'profile' });
      showToast(`أهلاً بك يا ${user.name}! يمكنك رفع كتابك الآن من ملفك الشخصي.`);
    } else {
      showToast(`مرحباً ${user.name} في معرض الكتب.`);
    }
  };

  const handleLogout = async () => {
    await signOut(auth).catch(() => {});
    setCurrentUser(null);
    setEnteredAsGuestReader(false);
    setView({ type: 'catalog' });
    refreshBooks(null);
  };

  const handleBookUploaded = (book: BookSummary) => {
    setBooks((prev) => [book, ...prev.filter((b) => b.id !== book.id)]);
    setEnteredAsGuestReader(true);
    setView({ type: 'book', bookId: book.id });
    showToast(
      `تم حفظ «${book.title}» في Firebase (${book.visibility === 'public' ? 'عرض للجميع' : 'خاص بي أنا'}).`
    );
  };

  const handleTogglePrivacy = async (bookId: string, next: BookVisibility) => {
    if (!currentUser) return;
    await updateBookPrivacy(bookId, currentUser.uid, next);
    setBooks((prev) =>
      prev.map((b) => (b.id === bookId ? { ...b, visibility: next } : b))
    );
    showToast(next === 'public' ? 'أصبح الكتاب متاحاً للجميع.' : 'أصبح الكتاب خاصاً بك فقط.');
  };

  const handleDeleteBook = async (bookId: string) => {
    if (!currentUser) return;
    await deleteBookCompletely(bookId, currentUser.uid);
    setBooks((prev) => prev.filter((b) => b.id !== bookId));
    showToast('تم حذف الكتاب من المعرض.');
  };

  const openRoleAuth = (role: UserRole | null) => {
    setAuthInitialRole(role);
    setShowAuthModal(true);
  };

  const showWelcomeGate =
    authReady && !currentUser && !enteredAsGuestReader && view.type === 'catalog';

  return (
    <div dir="rtl" className="min-h-screen bg-[#05070E] text-white flex flex-col">
      <OfflineIndicator />

      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse 80% 45% at 50% 0%, rgba(16, 36, 86, 0.45) 0%, rgba(5, 7, 14, 0.98) 70%)',
        }}
      />

      {/* Top Navigation Header (Unconditional: "ارفع كتاب جديد" & "بوابة الناشر" always visible) */}
      <header className="sticky top-0 z-40 bg-[#070B17]/95 backdrop-blur-md border-b border-[#D4AF37]/30">
        <div className="max-w-5xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setEnteredAsGuestReader(true);
              setView({ type: 'catalog' });
            }}
            className="flex items-center gap-3 text-right cursor-pointer"
          >
            <img
              src="/pwa-192x192.png"
              alt="معرض الكتب"
              className="w-10 h-10 rounded-xl border border-[#D4AF37]/60 shadow-sm shrink-0"
            />
            <div>
              <h1 className="text-lg font-black text-[#F3E5AB] leading-tight">معرض الكتب</h1>
              <p className="text-[11px] text-slate-400">مكتبة EPUB / PDF ومحول النصوص</p>
            </div>
          </button>

          <div className="flex items-center gap-2 flex-wrap">
            <PWAInstallButton variant="dark" />

            <button
              type="button"
              onClick={() => setView({ type: 'publisher' })}
              className={`px-3.5 py-2 rounded-xl border text-xs font-extrabold flex items-center gap-1.5 cursor-pointer ${
                view.type === 'publisher'
                  ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#F3E5AB]'
                  : 'bg-[#0B1633] border-[#D4AF37]/45 hover:border-[#D4AF37] text-[#F3E5AB]'
              }`}
            >
              <PenTool className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span>بوابة الناشر</span>
            </button>

            <button
              type="button"
              onClick={() => openUploadModal('choose')}
              className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] via-[#E8C864] to-[#C89B2B] text-[#05070E] font-black text-xs flex items-center gap-1.5 hover:brightness-105 cursor-pointer shadow-md"
            >
              <Plus className="w-4 h-4" />
              <span>ارفع كتاب جديد</span>
            </button>

            <button
              type="button"
              onClick={() => openUploadModal('file')}
              className="px-3 py-2 rounded-xl bg-[#0B1633] border border-[#D4AF37]/60 hover:border-[#D4AF37] text-[#F3E5AB] font-extrabold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span>رفع ملف EPUB / PDF</span>
            </button>

            <button
              type="button"
              onClick={() => openUploadModal('text')}
              className="px-3 py-2 rounded-xl bg-[#0B1633] border border-emerald-500/60 hover:border-emerald-400 text-emerald-300 font-extrabold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>تحويل نص لكتاب</span>
            </button>

            {currentUser ? (
              <button
                type="button"
                onClick={() => setView({ type: 'profile' })}
                className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  view.type === 'profile'
                    ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#F3E5AB]'
                    : 'bg-[#0B1633] border-slate-700 hover:border-[#D4AF37] text-slate-100'
                }`}
              >
                <User className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>الملف الشخصي ({currentUser.name})</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openRoleAuth(null)}
                className="px-3.5 py-2 rounded-xl bg-[#0B1633] border border-[#D4AF37]/60 hover:border-[#D4AF37] text-[#F3E5AB] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <User className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>دخول / إنشاء حساب</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl bg-[#0B1633] border border-[#D4AF37] text-[#F3E5AB] px-4 py-2.5 text-xs font-bold shadow-2xl">
          {toastMsg}
        </div>
      )}

      <main className="relative z-10 flex-1">
        {!authReady ? (
          <div className="min-h-[60vh] flex items-center justify-center gap-2 text-[#F3E5AB]">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span className="text-sm font-bold">جاري تشغيل المعرض...</span>
          </div>
        ) : view.type === 'publisher' ? (
          /* Dedicated Publisher Portal ("بوابة الناشر") */
          <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  setEnteredAsGuestReader(true);
                  setView({ type: 'catalog' });
                }}
                className="px-3.5 py-2 rounded-xl bg-[#0B1633] border border-slate-700 hover:border-[#D4AF37] text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
                <span>العودة للمعرض</span>
              </button>

              {!currentUser && (
                <button
                  type="button"
                  onClick={() => openRoleAuth('author')}
                  className="px-4 py-2 rounded-xl bg-[#0B1633] border border-[#D4AF37]/60 text-[#F3E5AB] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                >
                  <PenTool className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>تسجيل بيانات الكاتب / المؤلف</span>
                </button>
              )}
            </div>

            <section className="rounded-2xl bg-[#070B17] border border-[#D4AF37]/45 p-6 space-y-5 shadow-2xl">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <h2 className="text-2xl font-black text-[#F3E5AB]">بوابة الناشر</h2>
                  <p className="text-xs sm:text-sm text-slate-300">
                    ارفع كتاباً جاهزاً (EPUB / PDF) أو حوّل نصوصك إلى كتاب محفوظ في Firebase
                    ويعرض فوراً في المعرض.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => openUploadModal('choose')}
                  className="px-5 py-3 rounded-xl bg-gradient-to-r from-[#D4AF37] via-[#E8C864] to-[#C89B2B] text-[#05070E] font-black text-sm flex items-center gap-2 hover:brightness-105 cursor-pointer shadow-lg"
                >
                  <Plus className="w-4 h-4" />
                  <span>ارفع كتاب جديد</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <button
                  type="button"
                  onClick={() => openUploadModal('file')}
                  className="rounded-2xl bg-[#0B1633] hover:bg-[#10204A] border-2 border-[#D4AF37]/70 hover:border-[#D4AF37] p-5 text-right space-y-2.5 transition-all cursor-pointer"
                >
                  <div className="w-11 h-11 rounded-xl bg-[#D4AF37]/20 border border-[#D4AF37]/60 flex items-center justify-center text-[#F3E5AB]">
                    <Upload className="w-5 h-5" />
                  </div>
                  <div className="text-base font-black text-[#F3E5AB]">رفع ملف EPUB / PDF</div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    ارفع ملف EPUB أو PDF جاهز مع الغلاف واسم الكتاب وسيقوم التطبيق بتحويله وحفظه
                    مباشرة.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => openUploadModal('text')}
                  className="rounded-2xl bg-[#0B1633] hover:bg-[#10204A] border-2 border-emerald-500/60 hover:border-emerald-400 p-5 text-right space-y-2.5 transition-all cursor-pointer"
                >
                  <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-400/50 flex items-center justify-center text-emerald-300">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div className="text-base font-black text-emerald-300">تحويل نص لكتاب</div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    اكتب النص أو ارفع ملف Word (.docx) أو TXT وحوّله داخل التطبيق إلى PDF أو EPUB.
                  </p>
                </button>
              </div>
            </section>

            {/* Author's Uploaded Books List in Publisher Portal */}
            <section className="rounded-2xl bg-[#070B17] border border-slate-800 p-5 space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h3 className="text-base font-black text-[#F3E5AB]">
                  كتبي في المعرض ({myBooks.length})
                </h3>
                <button
                  type="button"
                  onClick={() => openUploadModal('choose')}
                  className="text-xs font-bold text-[#F3E5AB] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>ارفع كتاب جديد</span>
                </button>
              </div>

              {myBooks.length === 0 ? (
                <p className="text-xs text-slate-400">
                  لا توجد كتب مسجلة بحسابك بعد. اضغط على «ارفع كتاب جديد» للبدء فوراً.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {myBooks.map((b) => (
                    <div
                      key={b.id}
                      className="rounded-xl bg-[#0B1633]/80 border border-slate-800 p-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <button
                        type="button"
                        onClick={() => setView({ type: 'book', bookId: b.id })}
                        className="flex items-center gap-3 text-right cursor-pointer group"
                      >
                        <div className="w-11 h-14 rounded-lg overflow-hidden bg-[#070B17] border border-[#D4AF37]/40 shrink-0 flex items-center justify-center">
                          {b.coverDataUrl ? (
                            <img
                              src={b.coverDataUrl}
                              alt={b.title}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <BookOpen className="w-5 h-5 text-[#D4AF37]" />
                          )}
                        </div>
                        <div>
                          <div className="text-sm font-black text-white group-hover:text-[#F3E5AB]">
                            {b.title}
                          </div>
                          <div className="text-[11px] text-slate-400">{b.chaptersCount} فصل</div>
                        </div>
                      </button>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleTogglePrivacy(
                              b.id,
                              b.visibility === 'public' ? 'private' : 'public'
                            )
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1.5 cursor-pointer ${
                            b.visibility === 'public'
                              ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300'
                              : 'bg-slate-900 border-slate-600 text-slate-200'
                          }`}
                        >
                          {b.visibility === 'public' ? (
                            <>
                              <Globe className="w-3.5 h-3.5" />
                              <span>عرض للجميع</span>
                            </>
                          ) : (
                            <>
                              <Lock className="w-3.5 h-3.5" />
                              <span>خاص بي أنا</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteBook(b.id)}
                          className="p-2 rounded-lg bg-rose-950/50 border border-rose-500/30 text-rose-300 hover:bg-rose-900/60 cursor-pointer"
                          title="حذف الكتاب"
                          aria-label="حذف الكتاب"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : showWelcomeGate ? (
          /* Welcome Gate: هل أنت كاتب أم قارئ؟ + direct "ارفع كتاب جديد" access */
          <div className="max-w-3xl mx-auto px-4 py-10 space-y-6">
            <div className="text-center space-y-2">
              <img
                src="/pwa-192x192.png"
                alt="شعار معرض الكتب"
                className="w-20 h-20 rounded-2xl border-2 border-[#D4AF37]/70 mx-auto shadow-lg"
              />
              <h2 className="text-2xl sm:text-3xl font-black text-[#F3E5AB] pt-2">
                مرحباً بك في معرض الكتب
              </h2>
              <p className="text-sm text-slate-300">
                هل أنت كاتب أم قارئ؟ اختر صفتك أو ابدأ برفع كتابك مباشرة:
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => setView({ type: 'publisher' })}
                className="group rounded-2xl bg-[#070B17] hover:bg-[#0B1633] border-2 border-[#D4AF37]/70 hover:border-[#D4AF37] p-6 text-right space-y-3 transition-all cursor-pointer shadow-xl"
              >
                <div className="w-12 h-12 rounded-xl bg-[#D4AF37]/20 border border-[#D4AF37]/60 flex items-center justify-center text-[#F3E5AB]">
                  <PenTool className="w-6 h-6" />
                </div>
                <div className="text-xl font-black text-[#F3E5AB]">أنا كاتب / مؤلف</div>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  افتح بوابة الناشر لرفع كتبك (EPUB / PDF) أو تحويل النصوص إلى كتب مع التحكم في
                  الخصوصية ومتابعة تعليقات القراء.
                </p>
                <div className="pt-2 text-xs font-black text-[#D4AF37] flex items-center gap-1 group-hover:gap-2 transition-all">
                  <span>دخول بوابة الناشر</span>
                  <ArrowLeft className="w-4 h-4" />
                </div>
              </button>

              <button
                type="button"
                onClick={() => setEnteredAsGuestReader(true)}
                className="group rounded-2xl bg-[#070B17] hover:bg-[#0B1633] border-2 border-slate-700 hover:border-[#D4AF37] p-6 text-right space-y-3 transition-all cursor-pointer shadow-xl"
              >
                <div className="w-12 h-12 rounded-xl bg-slate-800 border border-slate-600 flex items-center justify-center text-white">
                  <BookOpen className="w-6 h-6" />
                </div>
                <div className="text-xl font-black text-white">أنا قارئ</div>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  تصفح جميع الكتب والملفات المنشورة للجميع واقرأ الفصول كاملة وشارك تعليقك بعد
                  القراءة.
                </p>
                <div className="pt-2 text-xs font-black text-slate-200 group-hover:text-[#F3E5AB] flex items-center gap-1 group-hover:gap-2 transition-all">
                  <span>تصفح الكتب المنشورة ({books.length})</span>
                  <ArrowLeft className="w-4 h-4" />
                </div>
              </button>
            </div>

            <div className="flex flex-wrap justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => openUploadModal('file')}
                className="px-5 py-3 rounded-xl bg-gradient-to-r from-[#D4AF37] via-[#E8C864] to-[#C89B2B] text-[#05070E] font-black text-sm inline-flex items-center gap-2 hover:brightness-105 cursor-pointer shadow-lg"
              >
                <Upload className="w-4 h-4" />
                <span>رفع ملف EPUB / PDF</span>
              </button>

              <button
                type="button"
                onClick={() => openUploadModal('text')}
                className="px-5 py-3 rounded-xl bg-[#0B1633] border-2 border-emerald-500/60 hover:border-emerald-400 text-emerald-300 font-black text-sm inline-flex items-center gap-2 cursor-pointer shadow-lg"
              >
                <Sparkles className="w-4 h-4" />
                <span>تحويل نص لكتاب</span>
              </button>
            </div>
          </div>
        ) : view.type === 'book' ? (
          <BookDetailsAndReader
            bookId={view.bookId}
            currentUser={currentUser}
            onBack={() => setView({ type: 'catalog' })}
            onRequestSignIn={() => openRoleAuth('reader')}
            onBookPrivacyUpdated={(id, vis) =>
              setBooks((prev) =>
                prev.map((b) => (b.id === id ? { ...b, visibility: vis } : b))
              )
            }
          />
        ) : view.type === 'profile' && currentUser ? (
          <AuthorProfileView
            user={currentUser}
            myBooks={myBooks}
            onBack={() => setView({ type: 'catalog' })}
            onLogout={handleLogout}
            onOpenUpload={() => openUploadModal('choose')}
            onBecomeAuthor={() => openRoleAuth('author')}
            onOpenBook={(bookId) => setView({ type: 'book', bookId })}
            onTogglePrivacy={handleTogglePrivacy}
            onDeleteBook={handleDeleteBook}
          />
        ) : (
          <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">
            {books.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[240px] max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="ابحث عن كتاب..."
                    className="w-full rounded-xl bg-[#070B17] border border-slate-800 focus:border-[#D4AF37] pr-10 pl-4 py-2.5 text-sm text-white outline-none"
                  />
                </div>

                {!currentUser && (
                  <button
                    type="button"
                    onClick={() => openRoleAuth('author')}
                    className="text-xs font-bold text-[#F3E5AB] hover:underline flex items-center gap-1.5 cursor-pointer"
                  >
                    <PenTool className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>هل أنت كاتب؟ سجّل لنشر كتبك</span>
                  </button>
                )}
              </div>
            )}

            {loadingBooks ? (
              <div className="py-16 flex items-center justify-center gap-2 text-[#F3E5AB]">
                <Loader2 className="w-5 h-5 animate-spin" />
                <span className="text-sm font-bold">جاري تحميل الكتب...</span>
              </div>
            ) : books.length === 0 ? (
              <div className="rounded-2xl bg-[#070B17]/90 border border-[#D4AF37]/35 p-8 sm:p-12 text-center max-w-xl mx-auto space-y-5 mt-4">
                <div className="w-16 h-16 rounded-2xl bg-[#0B1633] border border-[#D4AF37]/50 flex items-center justify-center mx-auto text-[#D4AF37]">
                  <BookOpen className="w-8 h-8" />
                </div>

                <div className="space-y-2">
                  <h2 className="text-2xl font-black text-[#F3E5AB]">المعرض جاهز للكتب</h2>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    لا توجد كتب منشورة حتى الآن. اضغط على «ارفع كتاب جديد» لرفع ملف EPUB / PDF أو
                    تحويل نص لكتاب وإضافته للمعرض فوراً.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => openUploadModal('choose')}
                    className="px-6 py-3 rounded-xl bg-gradient-to-r from-[#D4AF37] via-[#E8C864] to-[#C89B2B] text-[#05070E] font-black text-sm inline-flex items-center gap-2 hover:brightness-105 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>ارفع كتاب جديد</span>
                  </button>

                  {!currentUser && (
                    <button
                      type="button"
                      onClick={() => openRoleAuth('author')}
                      className="px-5 py-3 rounded-xl bg-[#0B1633] border border-[#D4AF37]/60 text-[#F3E5AB] font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <PenTool className="w-4 h-4 text-[#D4AF37]" />
                      <span>التسجيل ككاتب / مؤلف</span>
                    </button>
                  )}
                </div>
              </div>
            ) : filteredBooks.length === 0 ? (
              <div className="text-center py-12 text-sm text-slate-400">
                لا توجد نتائج مطابقة لبحثك.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredBooks.map((book) => {
                  const isMine =
                    currentUser?.uid === book.authorId && currentUser?.role === 'author';
                  return (
                    <article
                      key={book.id}
                      onClick={() => setView({ type: 'book', bookId: book.id })}
                      className="group rounded-2xl bg-[#070B17] border border-slate-800 hover:border-[#D4AF37]/60 overflow-hidden transition-all flex flex-col cursor-pointer shadow-lg"
                    >
                      <div className="aspect-[16/10] bg-[#0B1633] relative overflow-hidden flex items-center justify-center">
                        {book.coverDataUrl ? (
                          <img
                            src={book.coverDataUrl}
                            alt={book.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : (
                          <BookOpen className="w-10 h-10 text-[#D4AF37]/70" />
                        )}

                        {isMine && (
                          <span
                            className={`absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 backdrop-blur-md ${
                              book.visibility === 'public'
                                ? 'bg-emerald-950/80 border border-emerald-400/50 text-emerald-200'
                                : 'bg-slate-950/85 border border-slate-500/50 text-slate-200'
                            }`}
                          >
                            {book.visibility === 'public' ? (
                              <>
                                <Globe className="w-3 h-3" />
                                <span>عرض للجميع</span>
                              </>
                            ) : (
                              <>
                                <Lock className="w-3 h-3" />
                                <span>خاص بي أنا</span>
                              </>
                            )}
                          </span>
                        )}
                      </div>

                      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                        <div className="space-y-1.5">
                          <h3 className="text-base font-black text-[#F3E5AB] group-hover:text-white transition-colors line-clamp-1">
                            {book.title}
                          </h3>
                          <p className="text-xs text-slate-400">بقلم: {book.authorName}</p>
                          {book.description && (
                            <p className="text-xs text-slate-300 line-clamp-2 leading-relaxed">
                              {book.description}
                            </p>
                          )}
                        </div>

                        <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-300 font-semibold">
                          <span>{book.chaptersCount} فصل</span>
                          <span className="text-[#F3E5AB]">اقرأ الكتاب</span>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      <AuthModal
        isOpen={showAuthModal}
        initialRole={authInitialRole}
        firebaseUser={firebaseUser}
        externalError={redirectAuthError}
        onEnterAsReader={() => {
          setEnteredAsGuestReader(true);
          setView({ type: 'catalog' });
        }}
        onClose={() => {
          setRedirectAuthError(null);
          setShowAuthModal(false);
        }}
        onSuccess={handleAuthSuccess}
      />

      {/* Always mounted unconditionally so clicking any "ارفع كتاب جديد" or "ارفع كتابك الآن" button opens it immediately */}
      <UploadEpubModal
        isOpen={showUploadModal}
        initialMode={uploadInitialMode}
        author={currentUser}
        onAuthorReady={(user) => {
          setCurrentUser(user);
          setEnteredAsGuestReader(true);
          refreshBooks(user);
        }}
        onClose={() => setShowUploadModal(false)}
        onUploadedAndConfigured={handleBookUploaded}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ExhibitionApp />
    </ErrorBoundary>
  );
}
