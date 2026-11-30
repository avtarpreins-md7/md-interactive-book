import React, { useState, useEffect } from 'react';
import {
  ArrowRight,
  PenTool,
  LogOut,
  Globe,
  Lock,
  Trash2,
  MessageSquare,
  Star,
  BookOpen,
  Plus,
  Loader2,
  Camera,
} from 'lucide-react';
import { AppUser, BookComment, BookSummary, BookVisibility } from '../types';
import {
  fetchAuthorComments,
  uploadAuthorAvatar,
  updateAuthorAvatarUrl,
} from '../utils/firestoreService';
import { resizeAvatarImage } from '../utils/imageResize';
import { AuthorAvatar } from './AuthorAvatar';

interface AuthorProfileViewProps {
  user: AppUser;
  myBooks: BookSummary[];
  onBack: () => void;
  onLogout: () => void;
  onOpenUpload: () => void;
  onBecomeAuthor: () => void;
  onOpenBook: (bookId: string) => void;
  onTogglePrivacy: (bookId: string, next: BookVisibility) => Promise<void>;
  onDeleteBook: (bookId: string) => Promise<void>;
  onAvatarUpdated?: (avatarUrl: string) => void;
}

export const AuthorProfileView: React.FC<AuthorProfileViewProps> = ({
  user,
  myBooks,
  onBack,
  onLogout,
  onOpenUpload,
  onBecomeAuthor,
  onOpenBook,
  onTogglePrivacy,
  onDeleteBook,
  onAvatarUpdated,
}) => {
  const [comments, setComments] = useState<BookComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setAvatarError('يرجى اختيار ملف صورة صالح.');
      return;
    }

    setAvatarError(null);
    setUploadingAvatar(true);
    try {
      const { blob, dataUrl } = await resizeAvatarImage(file, 240);
      const uploadedUrl = await uploadAuthorAvatar(user.uid, blob, dataUrl);
      const savedUrl = await updateAuthorAvatarUrl(user.uid, uploadedUrl);
      onAvatarUpdated?.(savedUrl);
    } catch {
      setAvatarError('تعذر تحديث الصورة الآن. حاول مرة أخرى.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  useEffect(() => {
    if (user.role !== 'author') return;
    let active = true;
    setLoadingComments(true);
    fetchAuthorComments(user.uid)
      .then((res) => {
        if (active) setComments(res);
      })
      .catch(() => {
        if (active) setComments([]);
      })
      .finally(() => {
        if (active) setLoadingComments(false);
      });
    return () => {
      active = false;
    };
  }, [user.uid, user.role]);

  return (
    <div dir="rtl" className="max-w-4xl mx-auto px-4 py-6 space-y-6">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="px-3.5 py-2 rounded-xl bg-[#0B1633] border border-slate-700 hover:border-[#D4AF37] text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowRight className="w-4 h-4" />
          <span>العودة للمعرض</span>
        </button>

        <button
          type="button"
          onClick={onLogout}
          className="px-3.5 py-2 rounded-xl bg-rose-950/60 border border-rose-500/40 hover:border-rose-400 text-rose-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>تسجيل الخروج</span>
        </button>
      </div>

      {/* User Card + Prominent "ارفع كتابك الآن" Button inside Profile */}
      <div className="rounded-2xl bg-[#070B17] border border-[#D4AF37]/45 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="relative shrink-0">
              <AuthorAvatar
                name={user.name}
                avatarUrl={user.avatarUrl || user.photoUrl}
                sizeClass="w-16 h-16"
                textSizeClass="text-2xl"
              />
              <label
                className="absolute -bottom-1 -left-1 w-7 h-7 rounded-full bg-[#D4AF37] text-[#05070E] border-2 border-[#070B17] flex items-center justify-center cursor-pointer shadow-md hover:brightness-110"
                title="تغيير صورة الملف الشخصي"
                aria-label="تغيير صورة الملف الشخصي"
              >
                {uploadingAvatar ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5" />
                )}
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploadingAvatar}
                  onChange={handleAvatarChange}
                  className="hidden"
                />
              </label>
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl font-black text-[#F3E5AB]">{user.name}</h1>
                <span className="px-2.5 py-0.5 rounded-lg bg-[#D4AF37]/20 border border-[#D4AF37]/50 text-[#F3E5AB] text-[11px] font-bold">
                  {user.role === 'author' ? 'كاتب / مؤلف' : 'قارئ'}
                </span>
              </div>
              <p className="text-xs text-slate-300" dir="ltr">
                {user.email}
              </p>
              {avatarError && <p className="text-[11px] text-rose-300 font-bold">{avatarError}</p>}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenUpload}
              className="px-5 py-3 rounded-xl bg-gradient-to-r from-[#D4AF37] via-[#E8C864] to-[#C89B2B] text-[#05070E] font-black text-sm flex items-center gap-2 shadow-lg hover:brightness-105 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>ارفع كتابك الآن</span>
            </button>

            {user.role !== 'author' && (
              <button
                type="button"
                onClick={onBecomeAuthor}
                className="px-4 py-2.5 rounded-xl bg-[#0B1633] border border-[#D4AF37]/60 hover:border-[#D4AF37] text-[#F3E5AB] font-extrabold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <PenTool className="w-4 h-4 text-[#D4AF37]" />
                <span>استكمال بيانات الكاتب</span>
              </button>
            )}
          </div>
        </div>

        {user.role === 'author' && (
          <div className="rounded-xl bg-[#0B1633]/70 border border-slate-800 p-3.5 text-xs text-slate-200 space-y-1.5">
            <div>
              <span className="text-slate-400">هل ألّفت كتباً سابقة: </span>
              <strong className="text-[#F3E5AB]">
                {user.hasPreviousBooks ? 'نعم' : 'لا، هذا أول كتاب لي'}
              </strong>
            </div>
            {user.hasPreviousBooks && user.previousBooksNote && (
              <div>
                <span className="text-slate-400">أعمال سابقة: </span>
                <span>{user.previousBooksNote}</span>
              </div>
            )}
            {user.bio && (
              <div>
                <span className="text-slate-400">النبذة: </span>
                <span>{user.bio}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {user.role === 'author' && (
        <>
          <section className="rounded-2xl bg-[#070B17] border border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h2 className="text-base font-black text-[#F3E5AB]">
                كتبي المرفوعة ({myBooks.length})
              </h2>
              <button
                type="button"
                onClick={onOpenUpload}
                className="text-xs font-bold text-[#F3E5AB] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>ارفع كتابك الآن</span>
              </button>
            </div>

            {myBooks.length === 0 ? (
              <p className="text-xs text-slate-400">
                لم تقم برفع أي كتاب بعد. اضغط على زر «ارفع كتابك الآن» أعلاه لرفع ملف EPUB / PDF أو
                تحويل نص إلى كتاب.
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
                      onClick={() => onOpenBook(b.id)}
                      className="flex items-center gap-3 text-right cursor-pointer group"
                    >
                      <div className="w-11 h-14 rounded-lg overflow-hidden bg-[#070B17] border border-[#D4AF37]/40 shrink-0 flex items-center justify-center">
                        {b.coverDataUrl ? (
                          <img src={b.coverDataUrl} alt={b.title} className="w-full h-full object-cover" />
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
                          onTogglePrivacy(b.id, b.visibility === 'public' ? 'private' : 'public')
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
                        onClick={() => onDeleteBook(b.id)}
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

          <section className="rounded-2xl bg-[#070B17] border border-[#D4AF37]/35 p-5 space-y-4">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-[#D4AF37]" />
              <h2 className="text-base font-black text-[#F3E5AB]">
                تعليقات وآراء القراء على كتبك ({comments.length})
              </h2>
            </div>

            {loadingComments ? (
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <Loader2 className="w-4 h-4 animate-spin text-[#D4AF37]" />
                <span>جاري تحميل التعليقات...</span>
              </div>
            ) : comments.length === 0 ? (
              <p className="text-xs text-slate-400">
                لا توجد تعليقات من القراء حتى الآن. عندما ينهي القارئ قراءة كتابك ويترك رأيه سيظهر هنا مباشرة.
              </p>
            ) : (
              <div className="space-y-3">
                {comments.map((cmt) => (
                  <div
                    key={cmt.id}
                    className="rounded-xl bg-[#0B1633]/70 border border-slate-800 p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-black text-white">{cmt.readerName}</span>
                        <span className="text-xs text-slate-400">علّق على</span>
                        <button
                          type="button"
                          onClick={() => onOpenBook(cmt.bookId)}
                          className="text-xs font-bold text-[#F3E5AB] hover:underline cursor-pointer"
                        >
                          «{cmt.bookTitle}»
                        </button>
                      </div>
                      <div className="flex items-center gap-0.5">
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
                    <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-line">
                      {cmt.text}
                    </p>
                    <div className="text-[11px] text-slate-400">
                      {new Date(cmt.createdAtMs).toLocaleString('ar-EG', {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};
