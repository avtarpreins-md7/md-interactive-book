import React, { useState, useEffect } from 'react';
import {
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Globe,
  Lock,
  MessageSquare,
  Star,
  Send,
  List,
  CheckCircle2,
  Loader2,
  LogIn,
  Download,
} from 'lucide-react';
import { AppUser, BookComment, BookVisibility, FullBook } from '../types';
import {
  fetchBookDetails,
  updateBookPrivacy,
  addBookComment,
} from '../utils/firestoreService';

interface BookDetailsAndReaderProps {
  bookId: string;
  currentUser: AppUser | null;
  onBack: () => void;
  onRequestSignIn: () => void;
  onBookPrivacyUpdated: (bookId: string, visibility: BookVisibility) => void;
}

export const BookDetailsAndReader: React.FC<BookDetailsAndReaderProps> = ({
  bookId,
  currentUser,
  onBack,
  onRequestSignIn,
  onBookPrivacyUpdated,
}) => {
  const [book, setBook] = useState<FullBook | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [mode, setMode] = useState<'overview' | 'read'>('overview');
  const [chapterIndex, setChapterIndex] = useState(0);
  const [fontSize, setFontSize] = useState(19);
  const [readerTheme, setReaderTheme] = useState<'dark' | 'sepia' | 'light'>('dark');
  const [showChapterMenu, setShowChapterMenu] = useState(false);

  const [rating, setRating] = useState(5);
  const [commentText, setCommentText] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);
  const [commentNotice, setCommentNotice] = useState<string | null>(null);
  const [commentError, setCommentError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetchBookDetails(bookId, currentUser)
      .then((res) => {
        if (!active) return;
        setBook(res);
        setChapterIndex(0);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'تعذر فتح الكتاب.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [bookId, currentUser]);

  const handleTogglePrivacy = async () => {
    if (!book || !currentUser) return;
    const next: BookVisibility = book.visibility === 'public' ? 'private' : 'public';
    try {
      await updateBookPrivacy(book.id, currentUser.uid, next);
      setBook({ ...book, visibility: next });
      onBookPrivacyUpdated(book.id, next);
    } catch {
      // handled gracefully
    }
  };

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!book || !currentUser) return;
    setCommentError(null);
    setCommentNotice(null);
    setSubmittingComment(true);
    try {
      const created: BookComment = await addBookComment(
        currentUser,
        {
          id: book.id,
          title: book.title,
          authorId: book.authorId,
          visibility: book.visibility,
        },
        rating,
        commentText
      );
      setBook({
        ...book,
        comments: [created, ...book.comments],
      });
      setCommentText('');
      setCommentNotice('تم نشر تعليقك بنجاح وسيظهر في ملف الكاتب!');
    } catch (err) {
      setCommentError(err instanceof Error ? err.message : 'تعذر إرسال التعليق.');
    } finally {
      setSubmittingComment(false);
    }
  };

  if (loading) {
    return (
      <div dir="rtl" className="min-h-[60vh] flex items-center justify-center text-[#F3E5AB] gap-2">
        <Loader2 className="w-5 h-5 animate-spin" />
        <span className="text-sm font-bold">جاري تحميل الكتاب...</span>
      </div>
    );
  }

  if (error || !book) {
    return (
      <div dir="rtl" className="max-w-xl mx-auto px-4 py-12 text-center space-y-4">
        <p className="text-rose-300 font-bold">{error || 'الكتاب غير متاح.'}</p>
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-2 rounded-xl bg-[#0B1633] border border-[#D4AF37]/50 text-[#F3E5AB] text-sm font-bold cursor-pointer"
        >
          العودة للمعرض
        </button>
      </div>
    );
  }

  const isOwner = Boolean(currentUser && currentUser.uid === book.authorId && currentUser.role === 'author');
  const currentChapter = book.chapters[chapterIndex] || book.chapters[0];
  const isLastChapter = chapterIndex >= book.chapters.length - 1;
  const avgRating =
    book.comments.length > 0
      ? (book.comments.reduce((acc, c) => acc + c.rating, 0) / book.comments.length).toFixed(1)
      : null;

  const readerThemeClasses =
    readerTheme === 'light'
      ? 'bg-[#FAFAFA] text-[#1E293B]'
      : readerTheme === 'sepia'
      ? 'bg-[#F4EAD5] text-[#2B1C11]'
      : 'bg-[#070B17] text-[#F1ECE1]';

  const renderCommentsSection = (afterFinishing = false) => (
    <section
      id="book-comments"
      className="rounded-2xl bg-[#070B17] border border-[#D4AF37]/35 p-5 sm:p-6 space-y-5 text-white"
    >
      <div className="flex items-center gap-2">
        <MessageSquare className="w-5 h-5 text-[#D4AF37]" />
        <h3 className="text-lg font-black text-[#F3E5AB]">
          {afterFinishing
            ? 'أتممت القراءة! شارك تعليقك ورأيك في الكتاب'
            : `التعليقات وآراء القراء (${book.comments.length})`}
        </h3>
      </div>

      {!currentUser ? (
        <div className="rounded-xl bg-[#0B1633]/80 border border-[#D4AF37]/35 p-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs sm:text-sm text-slate-200">
            سجّل الدخول بحسابك لكتابة تعليقك وتقييمك ليظهر للكاتب وللقراء.
          </p>
          <button
            type="button"
            onClick={onRequestSignIn}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C89B2B] text-[#05070E] font-black text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>دخول لكتابة تعليق</span>
          </button>
        </div>
      ) : (
        <form
          onSubmit={handleSubmitComment}
          className="space-y-3 rounded-xl bg-[#0B1633]/70 border border-slate-800 p-4"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-bold text-[#F3E5AB]">التعليق باسم: {currentUser.name}</span>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRating(star)}
                  className="p-1 cursor-pointer"
                  aria-label={`${star} نجوم`}
                >
                  <Star
                    className={`w-5 h-5 ${
                      star <= rating ? 'text-[#D4AF37] fill-[#D4AF37]' : 'text-slate-600'
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>

          <textarea
            rows={3}
            required
            minLength={2}
            maxLength={2000}
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            placeholder="اكتب رأيك وانطباعك بعد قراءة الكتاب..."
            className="w-full rounded-xl bg-[#070B17] border border-slate-700 focus:border-[#D4AF37] px-3.5 py-2.5 text-sm text-white outline-none resize-none"
          />

          {commentError && <div className="text-xs text-rose-300 font-semibold">{commentError}</div>}
          {commentNotice && (
            <div className="text-xs text-emerald-300 font-semibold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              <span>{commentNotice}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submittingComment}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C89B2B] text-[#05070E] font-black text-xs flex items-center gap-2 hover:brightness-105 disabled:opacity-50 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{submittingComment ? 'جاري النشر...' : 'إرسال التعليق'}</span>
          </button>
        </form>
      )}

      {book.comments.length === 0 ? (
        <p className="text-xs text-slate-400">لا توجد تعليقات بعد. كن أول من يشارك رأيه!</p>
      ) : (
        <div className="space-y-3">
          {book.comments.map((cmt) => (
            <div
              key={cmt.id}
              className="rounded-xl bg-[#0B1633]/60 border border-slate-800 p-4 space-y-2"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-sm font-black text-[#F3E5AB]">{cmt.readerName}</span>
                <div className="flex items-center gap-1">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star
                      key={i}
                      className={`w-3.5 h-3.5 ${
                        i < cmt.rating ? 'text-[#D4AF37] fill-[#D4AF37]' : 'text-slate-600'
                      }`}
                    />
                  ))}
                </div>
              </div>
              <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-line">{cmt.text}</p>
              <div className="text-[11px] text-slate-400">
                {new Date(cmt.createdAtMs).toLocaleDateString('ar-EG', {
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );

  if (mode === 'read' && currentChapter) {
    return (
      <div dir="rtl" className="max-w-4xl mx-auto px-4 py-6 space-y-5">
        <div className="sticky top-3 z-30 rounded-2xl bg-[#070B17]/95 backdrop-blur-md border border-[#D4AF37]/40 px-4 py-3 flex flex-wrap items-center justify-between gap-2 shadow-xl">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMode('overview')}
              className="px-3 py-1.5 rounded-lg bg-[#0B1633] border border-slate-700 text-xs font-bold text-slate-200 hover:border-[#D4AF37] flex items-center gap-1 cursor-pointer"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>صفحة الكتاب</span>
            </button>

            <button
              type="button"
              onClick={() => setShowChapterMenu((v) => !v)}
              className="px-3 py-1.5 rounded-lg bg-[#0B1633] border border-[#D4AF37]/40 text-xs font-bold text-[#F3E5AB] flex items-center gap-1.5 cursor-pointer"
            >
              <List className="w-3.5 h-3.5" />
              <span>
                الفصل {chapterIndex + 1} / {book.chapters.length}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFontSize((s) => Math.max(14, s - 2))}
              className="px-2.5 py-1 rounded-lg bg-[#0B1633] border border-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
            >
              A-
            </button>
            <button
              type="button"
              onClick={() => setFontSize((s) => Math.min(28, s + 2))}
              className="px-2.5 py-1 rounded-lg bg-[#0B1633] border border-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
            >
              A+
            </button>

            <div className="flex items-center gap-1 bg-[#0B1633] rounded-lg p-1 border border-slate-800">
              {(['dark', 'sepia', 'light'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setReaderTheme(t)}
                  className={`px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer ${
                    readerTheme === t ? 'bg-[#D4AF37] text-[#05070E]' : 'text-slate-300'
                  }`}
                >
                  {t === 'dark' ? 'داكن' : t === 'sepia' ? 'دافئ' : 'فاتح'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {showChapterMenu && (
          <div className="rounded-2xl bg-[#070B17] border border-[#D4AF37]/40 p-4 space-y-2">
            <div className="text-xs font-bold text-[#F3E5AB]">فصول الكتاب</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto">
              {book.chapters.map((ch, idx) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => {
                    setChapterIndex(idx);
                    setShowChapterMenu(false);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className={`text-right px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                    idx === chapterIndex
                      ? 'bg-[#D4AF37] text-[#05070E] border-[#D4AF37]'
                      : 'bg-[#0B1633] text-slate-200 border-slate-800 hover:border-[#D4AF37]/50'
                  }`}
                >
                  {idx + 1}. {ch.title}
                </button>
              ))}
            </div>
          </div>
        )}

        <article
          className={`rounded-2xl border border-[#D4AF37]/30 p-6 sm:p-10 shadow-2xl space-y-5 ${readerThemeClasses}`}
        >
          <header className="border-b border-current/15 pb-4 space-y-1">
            <div className="text-xs opacity-70 font-bold">{book.title}</div>
            <h2 className="text-2xl font-black font-editorial">{currentChapter.title}</h2>
          </header>

          <div className="space-y-4 leading-loose font-editorial" style={{ fontSize: `${fontSize}px` }}>
            {currentChapter.paragraphs.map((para, idx) => (
              <p key={idx}>{para}</p>
            ))}
          </div>

          <div className="pt-6 border-t border-current/15 flex items-center justify-between gap-3">
            <button
              type="button"
              disabled={chapterIndex === 0}
              onClick={() => {
                setChapterIndex((i) => Math.max(0, i - 1));
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="px-4 py-2 rounded-xl bg-black/20 border border-current/20 text-xs font-bold disabled:opacity-35 flex items-center gap-1 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
              <span>الفصل السابق</span>
            </button>

            {!isLastChapter ? (
              <button
                type="button"
                onClick={() => {
                  setChapterIndex((i) => Math.min(book.chapters.length - 1, i + 1));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="px-4 py-2 rounded-xl bg-[#D4AF37] text-[#05070E] text-xs font-black flex items-center gap-1 cursor-pointer"
              >
                <span>الفصل التالي</span>
                <ChevronLeft className="w-4 h-4" />
              </button>
            ) : (
              <span className="px-3 py-1.5 rounded-lg bg-emerald-500/20 text-xs font-bold flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4" />
                <span>نهاية الكتاب</span>
              </span>
            )}
          </div>
        </article>

        {isLastChapter && renderCommentsSection(true)}
      </div>
    );
  }

  return (
    <div dir="rtl" className="max-w-4xl mx-auto px-4 py-6 space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="px-3.5 py-2 rounded-xl bg-[#0B1633] border border-slate-700 hover:border-[#D4AF37] text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
      >
        <ArrowRight className="w-4 h-4" />
        <span>العودة إلى المعرض</span>
      </button>

      <div className="rounded-2xl bg-[#070B17] border border-[#D4AF37]/40 p-5 sm:p-7 flex flex-col sm:flex-row gap-6">
        <div className="w-40 sm:w-44 aspect-[5/7] rounded-xl overflow-hidden border-2 border-[#D4AF37]/60 bg-[#0B1633] shrink-0 mx-auto sm:mx-0 flex items-center justify-center">
          {book.coverDataUrl ? (
            <img src={book.coverDataUrl} alt={book.title} className="w-full h-full object-cover" />
          ) : (
            <div className="p-4 text-center space-y-2">
              <BookOpen className="w-10 h-10 text-[#D4AF37] mx-auto" />
              <div className="text-sm font-black text-[#F3E5AB]">{book.title}</div>
            </div>
          )}
        </div>

        <div className="flex-1 space-y-3 text-right">
          <div className="flex items-start justify-between gap-2 flex-wrap">
            <div>
              <h1 className="text-2xl sm:text-3xl font-black text-[#F3E5AB]">{book.title}</h1>
              <p className="text-sm text-slate-300 mt-1">بقلم: {book.authorName}</p>
            </div>

            {isOwner && (
              <button
                type="button"
                onClick={handleTogglePrivacy}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 cursor-pointer ${
                  book.visibility === 'public'
                    ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300'
                    : 'bg-slate-900 border-slate-600 text-slate-200'
                }`}
                title="اضغط لتبديل الخصوصية"
              >
                {book.visibility === 'public' ? (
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
            )}
          </div>

          {book.description && (
            <p className="text-sm text-slate-200 leading-relaxed">{book.description}</p>
          )}

          <div className="flex items-center gap-4 text-xs text-slate-300 font-semibold pt-1">
            <span>عدد الفصول: {book.chapters.length}</span>
            <span>التعليقات: {book.comments.length}</span>
            {avgRating && (
              <span className="text-[#F3E5AB] flex items-center gap-1">
                <Star className="w-3.5 h-3.5 fill-[#D4AF37] text-[#D4AF37]" />
                {avgRating}
              </span>
            )}
          </div>

          <div className="pt-2 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => {
                setChapterIndex(0);
                setMode('read');
              }}
              className="px-6 py-3 rounded-xl bg-gradient-to-r from-[#D4AF37] via-[#E8C864] to-[#C89B2B] text-[#05070E] font-black text-sm flex items-center gap-2 hover:brightness-105 cursor-pointer"
            >
              <BookOpen className="w-4 h-4" />
              <span>ابدأ القراءة الآن</span>
            </button>

            {book.fileUrl && (
              <a
                href={book.fileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-5 py-3 rounded-xl bg-[#0B1633] hover:bg-[#10204A] border border-[#D4AF37]/60 text-[#F3E5AB] font-extrabold text-sm flex items-center gap-2"
              >
                <Download className="w-4 h-4 text-[#D4AF37]" />
                <span>تحميل الملف</span>
              </a>
            )}
          </div>
        </div>
      </div>

      <section className="rounded-2xl bg-[#070B17] border border-slate-800 p-5 space-y-3">
        <h2 className="text-base font-black text-[#F3E5AB]">فصول الكتاب</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {book.chapters.map((ch, idx) => (
            <button
              key={ch.id}
              type="button"
              onClick={() => {
                setChapterIndex(idx);
                setMode('read');
              }}
              className="text-right px-4 py-3 rounded-xl bg-[#0B1633] hover:bg-[#10204A] border border-slate-800 hover:border-[#D4AF37]/50 text-sm font-bold text-slate-100 flex items-center justify-between gap-2 cursor-pointer"
            >
              <span>
                {idx + 1}. {ch.title}
              </span>
              <ChevronLeft className="w-4 h-4 text-[#D4AF37] shrink-0" />
            </button>
          ))}
        </div>
      </section>

      {renderCommentsSection(false)}
    </div>
  );
};
