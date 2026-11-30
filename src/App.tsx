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
  Users,
  ShieldCheck,
} from 'lucide-react';
import {
  onAuthStateChanged,
  signOut,
  getRedirectResult,
  User as FirebaseUser,
} from 'firebase/auth';
import { auth, formatGoogleAuthError } from './firebase';
import { AppUser, BookSummary, BookVisibility, PublicAuthor, UserRole } from './types';
import {
  ensureAuthorDocOnLogin,
  subscribeToPublicAuthors,
  subscribeToVisibleBooks,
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
import { AuthorAvatar } from './components/AuthorAvatar';

type ActiveView =
  | { type: 'catalog' }
  | { type: 'publisher' }
  | { type: 'book'; bookId: string }
  | { type: 'profile' };

function buildFallbackAppUser(fbUser: FirebaseUser): AppUser {
  const rawName = (fbUser.displayName || '').trim().slice(0, 80);
  return {
    uid: fbUser.uid,
    name: rawName.length >= 2 ? rawName : 'مؤلف',
    email: fbUser.email || '',
    photoUrl: fbUser.photoURL || '',
    avatarUrl: fbUser.photoURL || '',
    role: 'author',
    hasPreviousBooks: false,
    previousBooksNote: '',
    bio: '',
    createdAtMs: Date.now(),
  };
}

function ExhibitionApp() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);

  const [enteredAsGuestReader, setEnteredAsGuestReader] = useState(false);

  const [authors, setAuthors] = useState<PublicAuthor[]>([]);
  const [loadingAuthors, setLoadingAuthors] = useState(true);
  const [selectedAuthorUid, setSelectedAuthorUid] = useState<string | null>(null);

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

  // 1. Preserve login state across refreshes & mobile redirects with onAuthStateChanged
  // 2. Ensure author document in `authors/{uid}` via getDoc first (never overwrite existing)
  useEffect(() => {
    let active = true;

    const initRedirect = async () => {
      try {
        const redir = await getRedirectResult(auth);
        console.info('[Auth] getRedirectResult:', redir?.user ? redir.user.uid : null);
        if (redir?.user && active) {
          setFirebaseUser(redir.user);
          setEnteredAsGuestReader(true);
        }
      } catch (err) {
        console.error('[Auth] getRedirectResult error:', err);
        if (active) {
          const parsed = formatGoogleAuthError(err);
          setRedirectAuthError(parsed.message);
          setAuthInitialRole('author');
          setShowAuthModal(true);
        }
      }
    };

    initRedirect();

    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;
      console.info(
        '[Auth] onAuthStateChanged:',
        fbUser ? { uid: fbUser.uid, email: fbUser.email, emailVerified: fbUser.emailVerified } : null
      );
      setFirebaseUser(fbUser);

      if (fbUser) {
        setEnteredAsGuestReader(true);

        // Immediately reflect signed-in user in UI while Firestore syncs
        setCurrentUser((prev) =>
          prev && prev.uid === fbUser.uid ? prev : buildFallbackAppUser(fbUser)
        );

        let pendingDraft: PendingProfileDraft | null = null;
        try {
          const rawDraft = sessionStorage.getItem(PENDING_AUTH_DRAFT_KEY);
          if (rawDraft) {
            sessionStorage.removeItem(PENDING_AUTH_DRAFT_KEY);
            pendingDraft = JSON.parse(rawDraft) as PendingProfileDraft;
          }
        } catch {
          pendingDraft = null;
        }

        try {
          const ensuredProfile = await ensureAuthorDocOnLogin(fbUser, pendingDraft);
          if (!active) return;
          setCurrentUser(ensuredProfile);
          if (pendingDraft && ensuredProfile.role === 'author') {
            setView({ type: 'profile' });
          }
        } catch (err) {
          console.error('[Auth/Firestore] ensureAuthorDocOnLogin failed:', err);
          showToast('تعذر مزامنة ملف الكاتب مع Firestore — راجع Console للتفاصيل.');
        }
      } else {
        setCurrentUser(null);
      }

      if (active) setAuthReady(true);
    });

    return () => {
      active = false;
      unsubAuth();
    };
  }, [showToast]);

  // Real-time onSnapshot listeners for `authors` and `books` collections (after authReady)
  const activeUid = currentUser?.uid || firebaseUser?.uid || null;

  useEffect(() => {
    if (!authReady) return;
    setLoadingAuthors(true);
    setLoadingBooks(true);

    const unsubAuthors = subscribeToPublicAuthors(
      activeUid,
      (list) => {
        setAuthors(list);
        setLoadingAuthors(false);
      },
      (err) => {
        console.error('[Firestore] authors onSnapshot error:', err);
        setLoadingAuthors(false);
      }
    );

    const unsubBooks = subscribeToVisibleBooks(
      activeUid,
      (list) => {
        setBooks(list);
        setLoadingBooks(false);
      },
      (err) => {
        console.error('[Firestore] books onSnapshot error:', err);
        setLoadingBooks(false);
      }
    );

    return () => {
      unsubAuthors();
      unsubBooks();
    };
  }, [authReady, activeUid]);

  const effectiveUser: AppUser | null = useMemo(() => {
    if (currentUser) return currentUser;
    if (firebaseUser) return buildFallbackAppUser(firebaseUser);
    return null;
  }, [currentUser, firebaseUser]);

  const isSignedIn = Boolean(firebaseUser || currentUser);
  const displayName = effectiveUser?.name || firebaseUser?.displayName || 'حسابي';
  const displayPhoto =
    effectiveUser?.avatarUrl || effectiveUser?.photoUrl || firebaseUser?.photoURL || '';

  const authorAvatarByUid = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of authors) {
      const url = (a.avatarUrl || a.photoUrl || '').trim();
      if (url) map.set(a.uid, url);
    }
    if (effectiveUser?.uid) {
      const ownUrl = (
        effectiveUser.avatarUrl ||
        effectiveUser.photoUrl ||
        firebaseUser?.photoURL ||
        ''
      ).trim();
      if (ownUrl) map.set(effectiveUser.uid, ownUrl);
    }
    return map;
  }, [authors, effectiveUser, firebaseUser]);

  const bookCountsByAuthor = useMemo(() => {
    const counts = new Map<string, number>();
    for (const b of books) {
      counts.set(b.authorId, (counts.get(b.authorId) || 0) + 1);
    }
    return counts;
  }, [books]);

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return books.filter((b) => {
      if (selectedAuthorUid && b.authorId !== selectedAuthorUid) return false;
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        b.authorName.toLowerCase().includes(q) ||
        b.description.toLowerCase().includes(q)
      );
    });
  }, [books, searchQuery, selectedAuthorUid]);

  const myBooks = useMemo(() => {
    if (!activeUid) return [];
    return books.filter((b) => b.authorId === activeUid);
  }, [books, activeUid]);

  const selectedAuthorObj = useMemo(
    () => authors.find((a) => a.uid === selectedAuthorUid) || null,
    [authors, selectedAuthorUid]
  );

  const handleAuthSuccess = (user: AppUser) => {
    setCurrentUser(user);
    setEnteredAsGuestReader(true);
    if (user.role === 'author') {
      setView({ type: 'profile' });
      showToast(`أهلاً بك يا ${user.name}! يمكنك رفع كتابك الآن من حسابك.`);
    } else {
      showToast(`مرحباً ${user.name} في معرض الكتب.`);
    }
  };

  const handleLogout = async () => {
    await signOut(auth).catch(() => {});
    setFirebaseUser(null);
    setCurrentUser(null);
    setEnteredAsGuestReader(false);
    setSelectedAuthorUid(null);
    setView({ type: 'catalog' });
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
    if (!activeUid) return;
    await updateBookPrivacy(bookId, activeUid, next);
    showToast(next === 'public' ? 'أصبح الكتاب متاحاً للجميع.' : 'أصبح الكتاب خاصاً بك فقط.');
  };

  const handleDeleteBook = async (bookId: string) => {
    if (!activeUid) return;
    await deleteBookCompletely(bookId, activeUid);
    showToast('تم حذف الكتاب من المعرض.');
  };

  const openRoleAuth = (role: UserRole | null) => {
    setAuthInitialRole(role);
    setShowAuthModal(true);
  };

  const handleVerifyAuthState = async () => {
    let redirectRes: unknown = null;
    let redirectErr: unknown = null;
    try {
      redirectRes = await getRedirectResult(auth);
    } catch (err) {
      redirectErr = err;
    }

    const activeFbUser = auth.currentUser;
    console.info('[تأكيد الدخول] Diagnostic Check:', {
      getRedirectResult: redirectRes
        ? {
            uid: (redirectRes as { user?: FirebaseUser }).user?.uid || null,
            email: (redirectRes as { user?: FirebaseUser }).user?.email || null,
          }
        : null,
      getRedirectError: redirectErr || null,
      currentUser: activeFbUser
        ? {
            uid: activeFbUser.uid,
            email: activeFbUser.email,
            displayName: activeFbUser.displayName,
            emailVerified: activeFbUser.emailVerified,
            providerIds: activeFbUser.providerData.map((p) => p.providerId),
          }
        : null,
      appCurrentUserState: currentUser,
    });

    if (activeFbUser) {
      setFirebaseUser(activeFbUser);
      setEnteredAsGuestReader(true);
      try {
        const synced = await ensureAuthorDocOnLogin(activeFbUser);
        setCurrentUser(synced);
        showToast(`تم تأكيد الدخول: ${synced.name} (${synced.uid.slice(0, 6)}...) — راجع Console.`);
      } catch {
        showToast(`المستخدم مسجل (${activeFbUser.email || activeFbUser.uid}) — راجع Console.`);
      }
    } else {
      showToast('currentUser = null (غير مسجّل دخول بعد) — تمت الطباعة في Console.');
    }
  };

  const showWelcomeBanner =
    authReady && !isSignedIn && !enteredAsGuestReader && view.type === 'catalog';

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

      {/* Top Navigation Header — compact single-line horizontal controls */}
      <header className="sticky top-0 z-40 bg-[#070B17]/95 backdrop-blur-md border-b border-[#D4AF37]/30">
        <div className="max-w-6xl mx-auto px-3 sm:px-4 py-2 flex flex-wrap lg:flex-nowrap items-center justify-between gap-x-3 gap-y-1.5">
          {/* Brand */}
          <button
            type="button"
            onClick={() => {
              setEnteredAsGuestReader(true);
              setView({ type: 'catalog' });
            }}
            className="flex items-center gap-2 text-right cursor-pointer shrink-0 order-1"
          >
            <img
              src="/pwa-192x192.png"
              alt="معرض الكتب"
              className="w-8 h-8 rounded-lg border border-[#D4AF37]/60 shadow-sm shrink-0"
            />
            <h1 className="text-base sm:text-lg font-black text-[#F3E5AB] leading-none whitespace-nowrap">
              معرض الكتب
            </h1>
          </button>

          {/* User Account / Sign-in (stays on first line on mobile, far end on desktop) */}
          <div className="flex items-center shrink-0 order-2 lg:order-3">
            {isSignedIn ? (
              <div className="flex items-center gap-1.5 rounded-lg bg-[#0B1633] border border-[#D4AF37]/50 pr-1.5 pl-1 py-0.5">
                <AuthorAvatar
                  name={displayName}
                  avatarUrl={displayPhoto}
                  sizeClass="w-7 h-7"
                  textSizeClass="text-[11px]"
                />
                <span className="text-[11px] sm:text-xs font-bold text-slate-100 max-w-[85px] sm:max-w-[120px] truncate">
                  {displayName}
                </span>
                <button
                  type="button"
                  onClick={() => setView({ type: 'profile' })}
                  className={`px-2.5 py-1 rounded-md text-[11px] sm:text-xs font-black cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                    view.type === 'profile'
                      ? 'bg-[#D4AF37] text-[#05070E]'
                      : 'bg-[#D4AF37]/20 hover:bg-[#D4AF37]/30 text-[#F3E5AB]'
                  }`}
                >
                  حسابي
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => openRoleAuth(null)}
                className="px-2.5 py-1.5 rounded-lg bg-[#0B1633] border border-[#D4AF37]/60 hover:border-[#D4AF37] text-[#F3E5AB] text-[11px] sm:text-xs font-extrabold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              >
                <User className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                <span>دخول / إنشاء حساب</span>
              </button>
            )}
          </div>

          {/* All top action buttons aligned horizontally in one single line */}
          <nav
            aria-label="أدوات المعرض السريعة"
            className="w-full lg:w-auto lg:flex-1 order-3 lg:order-2 flex items-center lg:justify-center gap-1.5 overflow-x-auto no-scrollbar pt-1.5 lg:pt-0 border-t border-[#D4AF37]/15 lg:border-t-0"
          >
            <PWAInstallButton variant="dark" />

            <button
              type="button"
              onClick={() => openUploadModal('choose')}
              className="px-2.5 py-1.5 sm:px-3 rounded-lg bg-gradient-to-r from-[#D4AF37] via-[#E8C864] to-[#C89B2B] text-[#05070E] font-black text-[11px] sm:text-xs flex items-center gap-1 hover:brightness-105 cursor-pointer shadow-sm whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>ارفع كتاب جديد</span>
            </button>

            <button
              type="button"
              onClick={() => setView({ type: 'publisher' })}
              className={`px-2.5 py-1.5 sm:px-3 rounded-lg border text-[11px] sm:text-xs font-extrabold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${
                view.type === 'publisher'
                  ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#F3E5AB]'
                  : 'bg-[#0B1633] border-[#D4AF37]/45 hover:border-[#D4AF37] text-[#F3E5AB]'
              }`}
            >
              <PenTool className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
              <span>بوابة الناشر</span>
            </button>

            <button
              type="button"
              onClick={() => openUploadModal('file')}
              className="px-2.5 py-1.5 sm:px-3 rounded-lg bg-[#0B1633] border border-[#D4AF37]/60 hover:border-[#D4AF37] text-[#F3E5AB] font-extrabold text-[11px] sm:text-xs flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
              <span>رفع ملف EPUB / PDF</span>
            </button>

            <button
              type="button"
              onClick={() => openUploadModal('text')}
              className="px-2.5 py-1.5 sm:px-3 rounded-lg bg-[#0B1633] border border-emerald-500/60 hover:border-emerald-400 text-emerald-300 font-extrabold text-[11px] sm:text-xs flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>تحويل نص لكتاب</span>
            </button>
          </nav>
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

              {!isSignedIn && (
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
        ) : view.type === 'book' ? (
          <BookDetailsAndReader
            bookId={view.bookId}
            currentUser={effectiveUser}
            onBack={() => setView({ type: 'catalog' })}
            onRequestSignIn={() => openRoleAuth('reader')}
            onBookPrivacyUpdated={(id, vis) =>
              setBooks((prev) =>
                prev.map((b) => (b.id === id ? { ...b, visibility: vis } : b))
              )
            }
          />
        ) : view.type === 'profile' && effectiveUser ? (
          <AuthorProfileView
            user={effectiveUser}
            myBooks={myBooks}
            onBack={() => setView({ type: 'catalog' })}
            onLogout={handleLogout}
            onOpenUpload={() => openUploadModal('choose')}
            onBecomeAuthor={() => openRoleAuth('author')}
            onOpenBook={(bookId) => setView({ type: 'book', bookId })}
            onTogglePrivacy={handleTogglePrivacy}
            onDeleteBook={handleDeleteBook}
            onAvatarUpdated={(avatarUrl) => {
              setCurrentUser((prev) =>
                prev ? { ...prev, avatarUrl, photoUrl: prev.photoUrl || avatarUrl } : prev
              );
              showToast('تم تحديث صورة الملف الشخصي بنجاح.');
            }}
          />
        ) : (
          /* Main Catalog Page: Always renders "المؤلفون" & "الكتب" from Firestore (even if empty) */
          <div className="max-w-5xl mx-auto px-4 py-8 space-y-10">
            {/* Quick Auth Confirmation Bar ("تأكيد الدخول") */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#070B17]/90 border border-slate-800 px-4 py-3">
              <div className="text-xs text-slate-300">
                {isSignedIn ? (
                  <span>
                    أنت مسجّل الدخول الآن باسم{' '}
                    <strong className="text-[#F3E5AB]">{displayName}</strong>
                  </span>
                ) : (
                  <span>
                    غير مسجّل الدخول حالياً — يمكنك الدخول عبر Google (Popup) أو بالإيميل وكلمة
                    المرور
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={handleVerifyAuthState}
                className="px-3.5 py-2 rounded-xl bg-[#0B1633] hover:bg-[#10204A] border border-[#D4AF37]/60 text-[#F3E5AB] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-[#D4AF37]" />
                <span>تأكيد الدخول</span>
              </button>
            </div>

            {/* Non-blocking Role Banner when not signed in */}
            {showWelcomeBanner && (
              <section className="rounded-2xl bg-[#070B17]/95 border border-[#D4AF37]/45 p-6 space-y-5 shadow-2xl">
                <div className="flex flex-wrap items-center gap-4">
                  <img
                    src="/pwa-192x192.png"
                    alt="شعار معرض الكتب"
                    className="w-14 h-14 rounded-2xl border border-[#D4AF37]/70 shadow-md shrink-0"
                  />
                  <div>
                    <h2 className="text-xl sm:text-2xl font-black text-[#F3E5AB]">
                      مرحباً بك في معرض الكتب — هل أنت كاتب أم قارئ؟
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-300 mt-1">
                      القارئ يتصفح الكتب والمؤلفين فوراً بدون حساب، والكاتب يسجل عبر Google (Popup)
                      أو بالإيميل وكلمة المرور.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <button
                    type="button"
                    onClick={() => openRoleAuth('author')}
                    className="group rounded-2xl bg-[#0B1633] hover:bg-[#10204A] border-2 border-[#D4AF37]/70 hover:border-[#D4AF37] p-5 text-right space-y-2 transition-all cursor-pointer"
                  >
                    <div className="flex items-center justify-between">
                      <div className="w-10 h-10 rounded-xl bg-[#D4AF37]/20 border border-[#D4AF37]/60 flex items-center justify-center text-[#F3E5AB]">
                        <PenTool className="w-5 h-5" />
                      </div>
                      <ArrowLeft className="w-4 h-4 text-[#D4AF37] group-hover:-translate-x-1 transition-transform" />
                    </div>
                    <div className="text-lg font-black text-[#F3E5AB]">أنا كاتب / مؤلف</div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      تسجيل بيانات الكاتب والدخول عبر Google (Popup) أو بالإيميل لرفع الكتب
                      والتحكم في خصوصيتها.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setEnteredAsGuestReader(true)}
                    className="group rounded-2xl bg-[#0B1633] hover:bg-[#10204A] border-2 border-slate-700 hover:border-[#D4AF37] p-5 text-right space-y-2 transition-all cursor-pointer"
                  >
                    <div className="flex items-center justify-between">
                      <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-600 flex items-center justify-center text-white">
                        <BookOpen className="w-5 h-5" />
                      </div>
                      <ArrowLeft className="w-4 h-4 text-slate-300 group-hover:text-[#F3E5AB] group-hover:-translate-x-1 transition-transform" />
                    </div>
                    <div className="text-lg font-black text-white">أنا قارئ</div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      دخول مباشر للمعرض لقراءة جميع الكتب المنشورة وتصفح ملفات المؤلفين بدون تسجيل.
                    </p>
                  </button>
                </div>
              </section>
            )}

            {/* Section 1: "المؤلفون" from Firestore `authors` collection (always shown, even if empty) */}
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#0B1633] border border-[#D4AF37]/50 flex items-center justify-center text-[#D4AF37]">
                    <Users className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-xl font-black text-[#F3E5AB]">
                      المؤلفون ({authors.length})
                    </h2>
                    <p className="text-xs text-slate-400">
                      ملفات الكتّاب والمؤلفين المسجلين في المعرض (تحديث مباشر من Firebase)
                    </p>
                  </div>
                </div>

                {!isSignedIn && (
                  <button
                    type="button"
                    onClick={() => openRoleAuth('author')}
                    className="px-3.5 py-2 rounded-xl bg-[#0B1633] border border-[#D4AF37]/60 hover:border-[#D4AF37] text-[#F3E5AB] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <PenTool className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>سجّل كمؤلف</span>
                  </button>
                )}
              </div>

              {loadingAuthors ? (
                <div className="rounded-2xl bg-[#070B17] border border-slate-800 py-8 flex items-center justify-center gap-2 text-[#F3E5AB]">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span className="text-xs font-bold">جاري تحميل ملفات المؤلفين...</span>
                </div>
              ) : authors.length === 0 ? (
                <div className="rounded-2xl bg-[#070B17]/90 border border-slate-800 p-6 text-center space-y-3">
                  <p className="text-sm font-bold text-slate-300">
                    لا يوجد مؤلفون مسجلون في المعرض حتى الآن.
                  </p>
                  <p className="text-xs text-slate-400">
                    عند تسجيل الدخول ككاتب سيظهر ملفك الشخصي هنا تلقائياً ليتمكن القراء من متابعة
                    مؤلفاتك.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {authors.map((authorItem) => {
                    const count = bookCountsByAuthor.get(authorItem.uid) || 0;
                    const isSelected = selectedAuthorUid === authorItem.uid;
                    const isMe = activeUid === authorItem.uid;
                    return (
                      <button
                        key={authorItem.uid}
                        type="button"
                        onClick={() =>
                          setSelectedAuthorUid((prev) =>
                            prev === authorItem.uid ? null : authorItem.uid
                          )
                        }
                        className={`text-right rounded-2xl p-4 border transition-all cursor-pointer flex items-start gap-3.5 ${
                          isSelected
                            ? 'bg-[#10204A] border-[#D4AF37] shadow-lg'
                            : 'bg-[#070B17] border-slate-800 hover:border-[#D4AF37]/60'
                        }`}
                      >
                        <AuthorAvatar
                          name={authorItem.name}
                          avatarUrl={authorItem.avatarUrl || authorItem.photoUrl}
                          sizeClass="w-12 h-12"
                          textSizeClass="text-base"
                        />

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-black text-[#F3E5AB] truncate">
                              {authorItem.name}
                            </span>
                            {isMe && (
                              <span className="px-2 py-0.5 rounded bg-[#D4AF37]/20 border border-[#D4AF37]/50 text-[#F3E5AB] text-[10px] font-bold">
                                أنت
                              </span>
                            )}
                          </div>

                          <p className="text-xs text-slate-300 line-clamp-2 leading-relaxed">
                            {authorItem.bio ||
                              (authorItem.hasPreviousBooks && authorItem.previousBooksNote
                                ? `أعمال سابقة: ${authorItem.previousBooksNote}`
                                : 'كاتب ومؤلف في المعرض')}
                          </p>

                          <div className="pt-1 flex items-center justify-between text-[11px] text-slate-400">
                            <span>{count} كتاب منشور</span>
                            <span className="text-[#D4AF37] font-bold">
                              {isSelected ? 'عرض الكل' : 'عرض كتبه'}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Section 2: "الكتب" from Firestore `books` collection (always shown, even if empty) */}
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#0B1633] border border-[#D4AF37]/50 flex items-center justify-center text-[#D4AF37]">
                    <BookOpen className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-xl font-black text-[#F3E5AB]">
                      الكتب ({books.length})
                    </h2>
                    <p className="text-xs text-slate-400">
                      {selectedAuthorObj
                        ? `كتب المؤلف: ${selectedAuthorObj.name}`
                        : 'جميع الكتب المتاحة في المعرض (تحديث فوري من Firebase)'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {selectedAuthorUid && (
                    <button
                      type="button"
                      onClick={() => setSelectedAuthorUid(null)}
                      className="px-3 py-2 rounded-xl bg-[#0B1633] border border-[#D4AF37]/60 text-[#F3E5AB] text-xs font-bold cursor-pointer"
                    >
                      عرض كل الكتب
                    </button>
                  )}

                  <div className="relative min-w-[210px] sm:w-64">
                    <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="ابحث عن كتاب..."
                      className="w-full rounded-xl bg-[#070B17] border border-slate-800 focus:border-[#D4AF37] pr-9 pl-3 py-2 text-xs sm:text-sm text-white outline-none"
                    />
                  </div>
                </div>
              </div>

              {loadingBooks ? (
                <div className="rounded-2xl bg-[#070B17] border border-slate-800 py-12 flex items-center justify-center gap-2 text-[#F3E5AB]">
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span className="text-sm font-bold">جاري تحميل الكتب...</span>
                </div>
              ) : books.length === 0 ? (
                <div className="rounded-2xl bg-[#070B17]/90 border border-[#D4AF37]/35 p-8 sm:p-10 text-center space-y-4">
                  <div className="w-14 h-14 rounded-2xl bg-[#0B1633] border border-[#D4AF37]/50 flex items-center justify-center mx-auto text-[#D4AF37]">
                    <BookOpen className="w-7 h-7" />
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="text-lg font-black text-[#F3E5AB]">المعرض جاهز للكتب</h3>
                    <p className="text-xs sm:text-sm text-slate-300 leading-relaxed max-w-md mx-auto">
                      لا توجد كتب منشورة حتى الآن. اضغط على «ارفع كتاب جديد» لرفع ملف EPUB / PDF أو
                      تحويل نص لكتاب وإضافته للمعرض فوراً.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => openUploadModal('choose')}
                      className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] via-[#E8C864] to-[#C89B2B] text-[#05070E] font-black text-sm inline-flex items-center gap-2 hover:brightness-105 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>ارفع كتاب جديد</span>
                    </button>
                  </div>
                </div>
              ) : filteredBooks.length === 0 ? (
                <div className="rounded-2xl bg-[#070B17] border border-slate-800 text-center py-10 text-sm text-slate-400">
                  لا توجد كتب مطابقة للبحث أو الفلتر المحدد.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {filteredBooks.map((book) => {
                    const isMine = activeUid === book.authorId;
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
                          <div className="space-y-2">
                            <h3 className="text-base font-black text-[#F3E5AB] group-hover:text-white transition-colors line-clamp-1">
                              {book.title}
                            </h3>
                            <div className="flex items-center gap-2">
                              <AuthorAvatar
                                name={book.authorName}
                                avatarUrl={authorAvatarByUid.get(book.authorId)}
                                sizeClass="w-6 h-6"
                                textSizeClass="text-[11px]"
                              />
                              <p className="text-xs text-slate-400 truncate">
                                بقلم: {book.authorName}
                              </p>
                            </div>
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
            </section>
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
        author={effectiveUser}
        onAuthorReady={(user) => {
          setCurrentUser(user);
          setEnteredAsGuestReader(true);
        }}
        onRequestEmailAuth={() => {
          setShowUploadModal(false);
          openRoleAuth('author');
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
