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
} from 'lucide-react';
import { onAuthStateChanged, signOut, User as FirebaseUser } from 'firebase/auth';
import { auth } from './firebase';
import { AppUser, BookSummary, BookVisibility, UserRole } from './types';
import {
  getUserProfile,
  fetchVisibleBooks,
  updateBookPrivacy,
  deleteBookCompletely,
} from './utils/firestoreService';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { AuthModal } from './components/AuthModal';
import { UploadEpubModal } from './components/UploadEpubModal';
import { BookDetailsAndReader } from './components/BookDetailsAndReader';
import { AuthorProfileView } from './components/AuthorProfileView';

type ActiveView =
  | { type: 'catalog' }
  | { type: 'book'; bookId: string }
  | { type: 'profile' };

function ExhibitionApp() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);

  // Entry choice gate ("هل أنت كاتب أم قارئ؟") until user signs in OR picks "أنا قارئ"
  const [enteredAsGuestReader, setEnteredAsGuestReader] = useState(false);

  const [books, setBooks] = useState<BookSummary[]>([]);
  const [loadingBooks, setLoadingBooks] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  const [view, setView] = useState<ActiveView>({ type: 'catalog' });
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authInitialRole, setAuthInitialRole] = useState<UserRole | null>(null);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 4000);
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
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (fbUser) {
        try {
          const profile = await getUserProfile(fbUser.uid);
          setCurrentUser(profile);
          if (!profile) {
            // User signed in with Google, still needs to fill writer/reader details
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
      setAuthReady(true);
    });
    return () => unsub();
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
    setBooks((prev) => [book, ...prev]);
    setView({ type: 'book', bookId: book.id });
    showToast(
      `تم تجهيز «${book.title}» (${book.visibility === 'public' ? 'عرض للجميع' : 'خاص بي أنا'}).`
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

  const showWelcomeGate = authReady && !currentUser && !enteredAsGuestReader && view.type === 'catalog';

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

      {/* Top Navigation Header */}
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

            {currentUser?.role === 'author' && (
              <button
                type="button"
                onClick={() => setShowUploadModal(true)}
                className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C89B2B] text-[#05070E] font-black text-xs flex items-center gap-1.5 hover:brightness-105 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>ارفع كتاب جديد</span>
              </button>
            )}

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
        ) : showWelcomeGate ? (
          /* Clean Welcome Gate: هل أنت كاتب أم قارئ؟ */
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
                هل أنت كاتب أم قارئ؟ اختر صفتك للمتابعة:
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => openRoleAuth('author')}
                className="group rounded-2xl bg-[#070B17] hover:bg-[#0B1633] border-2 border-[#D4AF37]/70 hover:border-[#D4AF37] p-6 text-right space-y-3 transition-all cursor-pointer shadow-xl"
              >
                <div className="w-12 h-12 rounded-xl bg-[#D4AF37]/20 border border-[#D4AF37]/60 flex items-center justify-center text-[#F3E5AB]">
                  <PenTool className="w-6 h-6" />
                </div>
                <div className="text-xl font-black text-[#F3E5AB]">أنا كاتب / مؤلف</div>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  سجّل حسابك وبياناتك ككاتب، وارفع كتبك (EPUB / PDF) أو حوّل نصوصك إلى كتاب
                  مباشرة من ملفك الشخصي مع التحكم في الخصوصية.
                </p>
                <div className="pt-2 text-xs font-black text-[#D4AF37] flex items-center gap-1 group-hover:gap-2 transition-all">
                  <span>إنشاء حساب كاتب الآن</span>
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
            onOpenUpload={() => setShowUploadModal(true)}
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

                {currentUser?.role === 'author' ? (
                  <>
                    <div className="space-y-2">
                      <h2 className="text-2xl font-black text-[#F3E5AB]">المعرض جاهز لكتبك</h2>
                      <p className="text-sm text-slate-300 leading-relaxed">
                        لا توجد كتب مرفوعة بعد. اضغط على «ارفع كتاب جديد» لرفع ملف EPUB / PDF أو
                        تحويل نص لكتاب وإضافته للمعرض فوراً.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowUploadModal(true)}
                      className="px-6 py-3 rounded-xl bg-gradient-to-r from-[#D4AF37] via-[#E8C864] to-[#C89B2B] text-[#05070E] font-black text-sm inline-flex items-center gap-2 hover:brightness-105 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>ارفع كتاب جديد</span>
                    </button>
                  </>
                ) : (
                  <div className="space-y-3">
                    <h2 className="text-xl font-black text-[#F3E5AB]">المعرض فارغ حالياً</h2>
                    <p className="text-sm text-slate-300">
                      لا توجد كتب منشورة للعامة حتى الآن.
                    </p>
                    {!currentUser && (
                      <button
                        type="button"
                        onClick={() => openRoleAuth('author')}
                        className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C89B2B] text-[#05070E] font-black text-xs inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <PenTool className="w-4 h-4" />
                        <span>التسجيل ككاتب / مؤلف</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : filteredBooks.length === 0 ? (
              <div className="text-center py-12 text-sm text-slate-400">
                لا توجد نتائج مطابقة لبحثك.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredBooks.map((book) => {
                  const isMine = currentUser?.uid === book.authorId && currentUser?.role === 'author';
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
        onClose={() => setShowAuthModal(false)}
        onSuccess={handleAuthSuccess}
      />

      {currentUser?.role === 'author' && (
        <UploadEpubModal
          isOpen={showUploadModal}
          author={currentUser}
          onClose={() => setShowUploadModal(false)}
          onUploadedAndConfigured={handleBookUploaded}
        />
      )}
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
