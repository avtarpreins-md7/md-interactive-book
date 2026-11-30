import React, { useState, useEffect } from 'react';
import {
  X,
  Upload,
  BookOpen,
  Image as ImageIcon,
  Globe,
  Lock,
  CheckCircle2,
  Scissors,
  Loader2,
  FileText,
  Sparkles,
  ArrowRight,
  Download,
  FileUp,
} from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleProvider, formatGoogleAuthError } from '../firebase';
import { AppUser, BookSourceFormat, BookSummary, BookVisibility } from '../types';
import { parseEpubFile, ParsedEpubChapter } from '../utils/epubParser';
import { parsePdfFile } from '../utils/pdfParser';
import { parseTextOrWordFile } from '../utils/textSourceParser';
import {
  convertRawTextToChapters,
  generateEpubBlob,
  generatePdfBlob,
  triggerBlobDownload,
} from '../utils/bookConverter';
import { resizeCoverImageToJpeg } from '../utils/imageResize';
import {
  createBookWithChapters,
  ensureAuthorDocOnLogin,
  updateBookPrivacy,
} from '../utils/firestoreService';

export type UploadModalStartMode = 'choose' | 'file' | 'text';

interface UploadEpubModalProps {
  isOpen: boolean;
  initialMode?: UploadModalStartMode;
  author: AppUser | null;
  onAuthorReady: (user: AppUser) => void;
  onRequestEmailAuth?: () => void;
  onClose: () => void;
  onUploadedAndConfigured: (book: BookSummary) => void;
}

type ModalStep = 'choose' | 'file' | 'text' | 'privacy';
type OutputFormat = 'PDF' | 'EPUB';

export const UploadEpubModal: React.FC<UploadEpubModalProps> = ({
  isOpen,
  initialMode = 'choose',
  author,
  onAuthorReady,
  onRequestEmailAuth,
  onClose,
  onUploadedAndConfigured,
}) => {
  const [step, setStep] = useState<ModalStep>(initialMode);

  // Shared metadata & state
  const [bookTitle, setBookTitle] = useState('');
  const [description, setDescription] = useState('');
  const [coverDataUrl, setCoverDataUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Ready file (EPUB / PDF) state
  const [sourceFileName, setSourceFileName] = useState('');
  const [rawUploadedFile, setRawUploadedFile] = useState<File | null>(null);
  const [uploadedFormat, setUploadedFormat] = useState<'epub' | 'pdf'>('epub');
  const [parsing, setParsing] = useState(false);
  const [chapterMode, setChapterMode] = useState<'multi' | 'single'>('multi');
  const [singleChapterName, setSingleChapterName] = useState('الفصل الأول');
  const [chapters, setChapters] = useState<ParsedEpubChapter[]>([]);

  // Text-to-Book Converter state
  const [rawText, setRawText] = useState('');
  const [textFileName, setTextFileName] = useState('');
  const [loadingTextFile, setLoadingTextFile] = useState(false);
  const [outputFormat, setOutputFormat] = useState<OutputFormat>('PDF');
  const [defaultTextChapterTitle, setDefaultTextChapterTitle] = useState('الفصل الأول');
  const [convertedBlob, setConvertedBlob] = useState<Blob | null>(null);
  const [convertedFilename, setConvertedFilename] = useState('');

  // Privacy step state
  const [activeAuthor, setActiveAuthor] = useState<AppUser | null>(author);
  const [uploadedBook, setUploadedBook] = useState<BookSummary | null>(null);
  const [updatingPrivacy, setUpdatingPrivacy] = useState(false);

  useEffect(() => {
    setActiveAuthor(author);
  }, [author]);

  useEffect(() => {
    if (isOpen) {
      setStep(initialMode);
      setError(null);
    }
  }, [isOpen, initialMode]);

  if (!isOpen) return null;

  const resetAll = () => {
    setStep('choose');
    setBookTitle('');
    setDescription('');
    setCoverDataUrl('');
    setSaving(false);
    setError(null);
    setSourceFileName('');
    setRawUploadedFile(null);
    setUploadedFormat('epub');
    setParsing(false);
    setChapterMode('multi');
    setSingleChapterName('الفصل الأول');
    setChapters([]);
    setRawText('');
    setTextFileName('');
    setLoadingTextFile(false);
    setOutputFormat('PDF');
    setDefaultTextChapterTitle('الفصل الأول');
    setConvertedBlob(null);
    setConvertedFilename('');
    setUploadedBook(null);
    setUpdatingPrivacy(false);
  };

  const handleClose = () => {
    resetAll();
    onClose();
  };

  /**
   * Ensures there is an authenticated account with an `authors/{uid}` record in Firestore.
   * Uses `signInWithPopup` when not signed in yet.
   */
  const ensureVerifiedAuthor = async (): Promise<AppUser | null> => {
    let fbUser = auth.currentUser;
    if (!fbUser) {
      const cred = await signInWithPopup(auth, googleProvider);
      fbUser = cred.user;
      console.info('[Auth] Upload modal signInWithPopup succeeded:', fbUser.uid);
    }

    const ensured = await ensureAuthorDocOnLogin(fbUser);
    setActiveAuthor(ensured);
    onAuthorReady(ensured);
    return ensured;
  };

  const handleReadyFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const lower = file.name.toLowerCase();
    const isEpub = lower.endsWith('.epub');
    const isPdf = lower.endsWith('.pdf');

    if (!isEpub && !isPdf) {
      setError('يرجى اختيار ملف بصيغة EPUB أو PDF فقط.');
      return;
    }

    setError(null);
    setParsing(true);
    setSourceFileName(file.name);
    setRawUploadedFile(file);
    setUploadedFormat(isEpub ? 'epub' : 'pdf');
    try {
      const parsed = isEpub ? await parseEpubFile(file) : await parsePdfFile(file);
      setBookTitle((prev) => prev.trim() || parsed.title);
      setDescription((prev) => prev.trim() || parsed.description);
      if (!coverDataUrl && parsed.coverDataUrl) {
        setCoverDataUrl(parsed.coverDataUrl);
      }
      setChapters(parsed.chapters);
      if (parsed.chapters.length === 1) {
        setSingleChapterName(parsed.chapters[0].title || 'الفصل الأول');
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'تعذر قراءة الملف. تأكد من صلاحية ملف EPUB أو PDF.'
      );
      setChapters([]);
    } finally {
      setParsing(false);
    }
  };

  const handleTextSourceFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setLoadingTextFile(true);
    try {
      const extracted = await parseTextOrWordFile(file);
      setRawText(extracted);
      setTextFileName(file.name);
      if (!bookTitle.trim()) {
        const cleanTitle = file.name.replace(/\.(docx|txt)$/i, '').trim();
        if (cleanTitle) setBookTitle(cleanTitle);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر استخراج النص من الملف.');
    } finally {
      setLoadingTextFile(false);
    }
  };

  const handleCoverSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const jpegUrl = await resizeCoverImageToJpeg(file);
      setCoverDataUrl(jpegUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل صورة الغلاف.');
    }
  };

  const handleChapterTitleChange = (index: number, newTitle: string) => {
    setChapters((prev) =>
      prev.map((ch, idx) => (idx === index ? { ...ch, title: newTitle } : ch))
    );
  };

  const handleAutoSplitChapters = () => {
    if (chapters.length === 0) return;
    const allParagraphs = chapters.flatMap((c) => c.paragraphs);
    if (allParagraphs.length < 4) return;

    const targetCount = Math.min(12, Math.max(2, Math.ceil(allParagraphs.length / 18)));
    const chunkSize = Math.ceil(allParagraphs.length / targetCount);
    const split: ParsedEpubChapter[] = [];
    for (let i = 0; i < targetCount; i++) {
      const slice = allParagraphs.slice(i * chunkSize, (i + 1) * chunkSize);
      if (slice.length > 0) {
        split.push({
          id: `ch_split_${i + 1}`,
          title: `الفصل ${i + 1}`,
          paragraphs: slice,
        });
      }
    }
    setChapterMode('multi');
    setChapters(split);
  };

  const handleConfirmReadyFileOk = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!bookTitle.trim()) {
      setError('يرجى كتابة اسم الكتاب.');
      return;
    }
    if (chapters.length === 0) {
      setError('يرجى اختيار ملف EPUB أو PDF أولاً ليقوم التطبيق بتحويله.');
      return;
    }

    const finalChapters =
      chapterMode === 'single'
        ? [
            {
              title: singleChapterName.trim() || 'الفصل الأول',
              paragraphs: chapters.flatMap((c) => c.paragraphs),
            },
          ]
        : chapters.map((c, idx) => ({
            title: c.title.trim() || `الفصل ${idx + 1}`,
            paragraphs: c.paragraphs,
          }));

    setSaving(true);
    try {
      const verifiedAuthor = await ensureVerifiedAuthor();
      if (!verifiedAuthor) return;
      const created = await createBookWithChapters(verifiedAuthor, {
        title: bookTitle.trim(),
        description: description.trim(),
        coverDataUrl,
        visibility: 'private',
        chapters: finalChapters,
        sourceFile: rawUploadedFile,
        sourceFilename: sourceFileName,
        sourceFormat: uploadedFormat,
      });
      setConvertedBlob(null);
      setConvertedFilename('');
      setUploadedBook(created);
      setStep('privacy');
    } catch (err) {
      const authErr = formatGoogleAuthError(err);
      setError(
        authErr.code.startsWith('auth/')
          ? authErr.message
          : err instanceof Error
          ? err.message
          : 'تعذر حفظ الكتاب في Firebase.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConvertTextToBook = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanTitle = bookTitle.trim();
    if (!cleanTitle) {
      setError('يرجى كتابة اسم الكتاب.');
      return;
    }
    if (!rawText.trim()) {
      setError('يرجى كتابة النص أو رفع ملف Word / TXT أولاً.');
      return;
    }

    setSaving(true);
    try {
      const verifiedAuthor = await ensureVerifiedAuthor();
      if (!verifiedAuthor) return;
      const structuredChapters = convertRawTextToChapters(
        rawText,
        defaultTextChapterTitle.trim() || 'الفصل الأول'
      );

      const safeFileBase = cleanTitle.replace(/[\\/:*?"<>|]/g, '_');
      const generatedName = `${safeFileBase}.${outputFormat.toLowerCase()}`;
      const blob =
        outputFormat === 'EPUB'
          ? await generateEpubBlob({
              title: cleanTitle,
              authorName: verifiedAuthor.name,
              description: description.trim(),
              coverDataUrl,
              chapters: structuredChapters,
            })
          : await generatePdfBlob({
              title: cleanTitle,
              authorName: verifiedAuthor.name,
              description: description.trim(),
              coverDataUrl,
              chapters: structuredChapters,
            });

      const formatKey: BookSourceFormat = outputFormat === 'EPUB' ? 'text-epub' : 'text-pdf';
      const created = await createBookWithChapters(verifiedAuthor, {
        title: cleanTitle,
        description: description.trim(),
        coverDataUrl,
        visibility: 'private',
        chapters: structuredChapters.map((ch) => ({
          title: ch.title,
          paragraphs: ch.paragraphs,
        })),
        sourceFile: blob,
        sourceFilename: generatedName,
        sourceFormat: formatKey,
      });

      setConvertedBlob(blob);
      setConvertedFilename(generatedName);
      setUploadedBook(created);
      setStep('privacy');
    } catch (err) {
      const authErr = formatGoogleAuthError(err);
      setError(
        authErr.code.startsWith('auth/')
          ? authErr.message
          : err instanceof Error
          ? err.message
          : 'حدث خطأ أثناء تحويل النص إلى كتاب.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handlePickPrivacy = async (visibility: BookVisibility) => {
    if (!uploadedBook) return;
    const ownerUid = activeAuthor?.uid || uploadedBook.authorId;
    setUpdatingPrivacy(true);
    setError(null);
    try {
      await updateBookPrivacy(uploadedBook.id, ownerUid, visibility);
      const finalizedBook: BookSummary = { ...uploadedBook, visibility };
      onUploadedAndConfigured(finalizedBook);
      handleClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ إعداد الخصوصية.');
    } finally {
      setUpdatingPrivacy(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-[#070B17] border border-[#D4AF37]/50 text-white p-5 sm:p-6 shadow-2xl my-auto space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-black text-[#F3E5AB]">
              {step === 'choose' && 'ارفع كتاب جديد'}
              {step === 'file' && 'رفع ملف جاهز (EPUB / PDF)'}
              {step === 'text' && 'محول النصوص لكتاب'}
              {step === 'privacy' && 'اختر خصوصية الكتاب'}
            </h2>
            <p className="text-xs text-slate-300 mt-1">
              {step === 'choose' && 'اختر الطريقة المناسبة لإضافة كتابك إلى معرض الكتب:'}
              {step === 'file' &&
                'ارفع ملف EPUB أو PDF وصورة الغلاف — التطبيق يحوّل الكتاب ويحفظه في Firebase للعرض فوراً.'}
              {step === 'text' &&
                'اكتب النص أو ارفع ملف Word / TXT وحوّله داخل التطبيق إلى PDF أو EPUB مع الحفاظ على التنسيق.'}
              {step === 'privacy' &&
                `تم تحويل وحفظ «${uploadedBook?.title}» في المعرض بنجاح. من يستطيع مشاهدة هذا الكتاب؟`}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-lg bg-[#0B1633] text-slate-300 hover:text-white cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* STEP 1: Choose Mode */}
        {step === 'choose' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setStep('file');
              }}
              className="group rounded-2xl bg-[#0B1633] hover:bg-[#10204A] border-2 border-[#D4AF37]/60 hover:border-[#D4AF37] p-5 text-right space-y-3 transition-all cursor-pointer"
            >
              <div className="w-12 h-12 rounded-xl bg-[#D4AF37]/20 border border-[#D4AF37]/60 flex items-center justify-center text-[#F3E5AB]">
                <Upload className="w-6 h-6" />
              </div>
              <div className="text-base font-black text-[#F3E5AB]">
                1. رفع ملف جاهز EPUB / PDF
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                لديك كتاب جاهز بصيغة EPUB أو PDF؟ ارفعه الآن وسيقوم التطبيق بتحويله وتقسيم فصوله
                وعرضه مباشرة في المعرض.
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setError(null);
                setStep('text');
              }}
              className="group rounded-2xl bg-[#0B1633] hover:bg-[#10204A] border-2 border-emerald-500/50 hover:border-emerald-400 p-5 text-right space-y-3 transition-all cursor-pointer"
            >
              <div className="w-12 h-12 rounded-xl bg-emerald-500/15 border border-emerald-400/50 flex items-center justify-center text-emerald-300">
                <Sparkles className="w-6 h-6" />
              </div>
              <div className="text-base font-black text-emerald-300">
                2. تحويل نص لكتاب
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                اكتب النص أو ارفع ملف Word (.docx) أو TXT، واختر صيغة الإخراج (PDF أو EPUB)
                لتحويله وحفظه فوراً داخل التطبيق.
              </p>
            </button>
          </div>
        )}

        {/* STEP 2A: Ready EPUB / PDF Upload */}
        {step === 'file' && (
          <form onSubmit={handleConfirmReadyFileOk} className="space-y-4">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setStep('choose');
              }}
              className="text-xs font-bold text-slate-300 hover:text-[#F3E5AB] inline-flex items-center gap-1 cursor-pointer"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>تغيير الطريقة</span>
            </button>

            <label className="block rounded-xl border-2 border-dashed border-[#D4AF37]/45 hover:border-[#D4AF37] bg-[#0B1633]/60 p-4 text-center cursor-pointer transition-colors">
              <input
                type="file"
                accept=".epub,application/epub+zip,.pdf,application/pdf"
                onChange={handleReadyFileSelected}
                className="hidden"
              />
              <div className="flex flex-col items-center gap-2">
                {parsing ? (
                  <Loader2 className="w-7 h-7 text-[#D4AF37] animate-spin" />
                ) : (
                  <Upload className="w-7 h-7 text-[#D4AF37]" />
                )}
                <div className="text-sm font-bold text-[#F3E5AB]">
                  {parsing
                    ? 'جاري قراءة وتحويل الملف تلقائياً...'
                    : sourceFileName
                    ? `تم اختيار: ${sourceFileName}`
                    : 'اضغط لاختيار ملف بصيغة EPUB أو PDF'}
                </div>
                {chapters.length > 0 && !parsing && (
                  <span className="text-xs text-emerald-300 font-semibold">
                    تم استخراج {chapters.length} فصل جاهز للعرض
                  </span>
                )}
              </div>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-start">
              <div className="sm:col-span-2 space-y-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-300 block">اسم الكتاب</label>
                  <input
                    type="text"
                    required
                    maxLength={200}
                    value={bookTitle}
                    onChange={(e) => setBookTitle(e.target.value)}
                    placeholder="اكتب اسم الكتاب"
                    className="w-full rounded-xl bg-[#0B1633] border border-slate-700 focus:border-[#D4AF37] px-3.5 py-2.5 text-sm text-white outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-300 block">
                    نبذة عن الكتاب (اختياري)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={1000}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="وصف مختصر يظهر للقراء في صفحة الكتاب"
                    className="w-full rounded-xl bg-[#0B1633] border border-slate-700 focus:border-[#D4AF37] px-3.5 py-2 text-sm text-white outline-none resize-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-300 block">صورة الغلاف</label>
                <label className="block aspect-[5/7] rounded-xl border border-[#D4AF37]/40 hover:border-[#D4AF37] bg-[#0B1633] overflow-hidden cursor-pointer relative group">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleCoverSelected}
                    className="hidden"
                  />
                  {coverDataUrl ? (
                    <>
                      <img
                        src={coverDataUrl}
                        alt="غلاف الكتاب"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-xs font-bold text-[#F3E5AB]">
                        تغيير الغلاف
                      </div>
                    </>
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 p-2 text-center text-slate-300">
                      <ImageIcon className="w-6 h-6 text-[#D4AF37]" />
                      <span className="text-[11px] font-bold">ارفع صورة الغلاف</span>
                    </div>
                  )}
                </label>
              </div>
            </div>

            <div className="rounded-xl bg-[#0B1633]/70 border border-slate-800 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#F3E5AB]">إعدادات الفصول</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setChapterMode('multi')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                      chapterMode === 'multi'
                        ? 'bg-[#D4AF37] text-[#05070E]'
                        : 'bg-[#070B17] text-slate-300'
                    }`}
                  >
                    فصول متعددة ({chapters.length || 0})
                  </button>
                  <button
                    type="button"
                    onClick={() => setChapterMode('single')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                      chapterMode === 'single'
                        ? 'bg-[#D4AF37] text-[#05070E]'
                        : 'bg-[#070B17] text-slate-300'
                    }`}
                  >
                    فصل واحد
                  </button>
                </div>
              </div>

              {chapterMode === 'single' ? (
                <div className="space-y-1">
                  <label className="text-xs text-slate-300 block">اسم الفصل</label>
                  <input
                    type="text"
                    maxLength={160}
                    value={singleChapterName}
                    onChange={(e) => setSingleChapterName(e.target.value)}
                    placeholder="اكتب اسم الفصل"
                    className="w-full rounded-lg bg-[#070B17] border border-slate-700 focus:border-[#D4AF37] px-3 py-2 text-xs text-white outline-none"
                  />
                </div>
              ) : chapters.length > 0 ? (
                <div className="space-y-2">
                  {chapters.length <= 2 && chapters.flatMap((c) => c.paragraphs).length >= 8 && (
                    <button
                      type="button"
                      onClick={handleAutoSplitChapters}
                      className="text-[11px] font-bold text-[#F3E5AB] hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <Scissors className="w-3.5 h-3.5 text-[#D4AF37]" />
                      <span>تقسيم النص تلقائياً إلى عدة فصول</span>
                    </button>
                  )}
                  <div className="max-h-36 overflow-y-auto space-y-1.5 pl-1">
                    {chapters.map((ch, idx) => (
                      <div key={ch.id} className="flex items-center gap-2">
                        <span className="text-[11px] text-slate-400 w-10 shrink-0">
                          #{idx + 1}
                        </span>
                        <input
                          type="text"
                          maxLength={160}
                          value={ch.title}
                          onChange={(e) => handleChapterTitleChange(idx, e.target.value)}
                          placeholder={`اسم الفصل ${idx + 1}`}
                          className="flex-1 rounded-lg bg-[#070B17] border border-slate-700 focus:border-[#D4AF37] px-2.5 py-1.5 text-xs text-white outline-none"
                        />
                        <span className="text-[10px] text-slate-400 shrink-0">
                          {ch.paragraphs.length} فقرة
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-400">
                  عند رفع ملف EPUB أو PDF ستظهر الفصول هنا لتعديل أسمائها أو تقسيمها.
                </p>
              )}
            </div>

            {!activeAuthor && (
              <div className="rounded-xl bg-[#0B1633] border border-[#D4AF37]/40 px-3.5 py-2 text-[11px] text-[#F3E5AB]">
                سيُطلب منك تأكيد حساب Google عند الضغط على زر الحفظ لإيداع الكتاب باسمك في Firebase.
              </div>
            )}

            {error && (
              <div className="rounded-xl bg-rose-950/60 border border-rose-500/60 px-3.5 py-2.5 text-xs text-rose-200 font-semibold space-y-2">
                <div>{error}</div>
                {!activeAuthor && onRequestEmailAuth && (
                  <button
                    type="button"
                    onClick={onRequestEmailAuth}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500 text-[#05070E] font-black text-[11px] cursor-pointer"
                  >
                    الدخول بالإيميل وكلمة المرور بدلاً من Google
                  </button>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={parsing || saving || chapters.length === 0}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-[#D4AF37] via-[#E8C864] to-[#C89B2B] text-[#05070E] font-black text-sm hover:brightness-105 disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري الحفظ في Firebase وتجهيز الكتاب...</span>
                </>
              ) : (
                <>
                  <BookOpen className="w-4 h-4" />
                  <span>OK — تجهيز الكتاب</span>
                </>
              )}
            </button>
          </form>
        )}

        {/* STEP 2B: Text-to-Book Converter */}
        {step === 'text' && (
          <form onSubmit={handleConvertTextToBook} className="space-y-4">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setStep('choose');
              }}
              className="text-xs font-bold text-slate-300 hover:text-[#F3E5AB] inline-flex items-center gap-1 cursor-pointer"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>تغيير الطريقة</span>
            </button>

            {/* Output Format Selector */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-300 block">
                صيغة الإخراج المطلوبة
              </label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setOutputFormat('PDF')}
                  className={`rounded-xl border-2 px-4 py-2.5 flex items-center justify-center gap-2 text-sm font-black cursor-pointer transition-all ${
                    outputFormat === 'PDF'
                      ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#F3E5AB]'
                      : 'bg-[#0B1633] border-slate-700 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <FileText className="w-4 h-4" />
                  <span>PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOutputFormat('EPUB')}
                  className={`rounded-xl border-2 px-4 py-2.5 flex items-center justify-center gap-2 text-sm font-black cursor-pointer transition-all ${
                    outputFormat === 'EPUB'
                      ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#F3E5AB]'
                      : 'bg-[#0B1633] border-slate-700 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <BookOpen className="w-4 h-4" />
                  <span>EPUB</span>
                </button>
              </div>
            </div>

            {/* Text Input + Word/TXT Upload */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-300">
                  اكتب النص أو الصقه هنا
                </label>

                <label className="px-3 py-1.5 rounded-lg bg-[#0B1633] hover:bg-[#10204A] border border-[#D4AF37]/60 text-[#F3E5AB] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="file"
                    accept=".docx,.txt,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    onChange={handleTextSourceFileSelected}
                    className="hidden"
                  />
                  {loadingTextFile ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileUp className="w-3.5 h-3.5 text-[#D4AF37]" />
                  )}
                  <span>
                    {textFileName ? `تم رفع: ${textFileName}` : 'رفع ملف Word أو TXT'}
                  </span>
                </label>
              </div>

              <textarea
                rows={7}
                dir="auto"
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder={`اكتب نص كتابك هنا بنفس التنسيق...\n\nمثال لتقسيم الفصول تلقائياً:\nالفصل الأول\nهنا فقرات الفصل الأول...\n\nالفصل الثاني\nهنا فقرات الفصل الثاني...`}
                className="w-full rounded-xl bg-[#0B1633] border border-slate-700 focus:border-[#D4AF37] px-3.5 py-3 text-sm text-white leading-relaxed outline-none"
              />
              <p className="text-[11px] text-slate-400">
                يتم الحفاظ على الفقرات والتنسيق تلقائياً. أي سطر يبدأ بـ «الفصل» أو «الباب» أو «#»
                يُنشئ فصلاً جديداً في الكتاب.
              </p>
            </div>

            {/* Book Details & Cover */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-start">
              <div className="sm:col-span-2 space-y-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-300 block">اسم الكتاب</label>
                  <input
                    type="text"
                    required
                    maxLength={200}
                    value={bookTitle}
                    onChange={(e) => setBookTitle(e.target.value)}
                    placeholder="اكتب اسم الكتاب"
                    className="w-full rounded-xl bg-[#0B1633] border border-slate-700 focus:border-[#D4AF37] px-3.5 py-2.5 text-sm text-white outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-300 block">
                    اسم الفصل الافتراضي (اختياري)
                  </label>
                  <input
                    type="text"
                    maxLength={160}
                    value={defaultTextChapterTitle}
                    onChange={(e) => setDefaultTextChapterTitle(e.target.value)}
                    placeholder="الفصل الأول"
                    className="w-full rounded-xl bg-[#0B1633] border border-slate-700 focus:border-[#D4AF37] px-3.5 py-2 text-xs text-white outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-300 block">
                    نبذة عن الكتاب (اختياري)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={1000}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="وصف مختصر يظهر للقراء في صفحة الكتاب"
                    className="w-full rounded-xl bg-[#0B1633] border border-slate-700 focus:border-[#D4AF37] px-3.5 py-2 text-sm text-white outline-none resize-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-300 block">صورة الغلاف</label>
                <label className="block aspect-[5/7] rounded-xl border border-[#D4AF37]/40 hover:border-[#D4AF37] bg-[#0B1633] overflow-hidden cursor-pointer relative group">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleCoverSelected}
                    className="hidden"
                  />
                  {coverDataUrl ? (
                    <>
                      <img
                        src={coverDataUrl}
                        alt="غلاف الكتاب"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-xs font-bold text-[#F3E5AB]">
                        تغيير الغلاف
                      </div>
                    </>
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 p-2 text-center text-slate-300">
                      <ImageIcon className="w-6 h-6 text-[#D4AF37]" />
                      <span className="text-[11px] font-bold">ارفع صورة الغلاف</span>
                    </div>
                  )}
                </label>
              </div>
            </div>

            {!activeAuthor && (
              <div className="rounded-xl bg-[#0B1633] border border-[#D4AF37]/40 px-3.5 py-2 text-[11px] text-[#F3E5AB]">
                سيُطلب منك تأكيد حساب Google عند الضغط على «تحويل» لحفظ الكتاب باسمك في Firebase.
              </div>
            )}

            {error && (
              <div className="rounded-xl bg-rose-950/60 border border-rose-500/60 px-3.5 py-2.5 text-xs text-rose-200 font-semibold space-y-2">
                <div>{error}</div>
                {!activeAuthor && onRequestEmailAuth && (
                  <button
                    type="button"
                    onClick={onRequestEmailAuth}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500 text-[#05070E] font-black text-[11px] cursor-pointer"
                  >
                    الدخول بالإيميل وكلمة المرور بدلاً من Google
                  </button>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={saving || loadingTextFile || !rawText.trim() || !bookTitle.trim()}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-[#D4AF37] via-[#E8C864] to-[#C89B2B] text-[#05070E] font-black text-sm hover:brightness-105 disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري التحويل إلى {outputFormat} والحفظ في Firebase...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>تحويل إلى {outputFormat} وتجهيز للعرض</span>
                </>
              )}
            </button>
          </form>
        )}

        {/* STEP 3: Privacy Choice + Optional Converted File Download */}
        {step === 'privacy' && (
          <div className="space-y-4">
            <div className="rounded-xl bg-emerald-950/40 border border-emerald-500/40 px-4 py-3 flex items-center gap-2.5 text-xs text-emerald-200">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              <span>تم تحويل الكتاب وحفظه في المعرض بنجاح! اختر الآن خصوصية الكتاب:</span>
            </div>

            {convertedBlob && convertedFilename && (
              <button
                type="button"
                onClick={() => triggerBlobDownload(convertedBlob, convertedFilename)}
                className="w-full py-2.5 px-4 rounded-xl bg-[#0B1633] hover:bg-[#10204A] border border-[#D4AF37]/70 text-[#F3E5AB] text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4 text-[#D4AF37]" />
                <span>تحميل نسخة {outputFormat} المحوّلة ({convertedFilename})</span>
              </button>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={updatingPrivacy}
                onClick={() => handlePickPrivacy('public')}
                className="rounded-2xl bg-[#0B1633] hover:bg-[#10204A] border-2 border-[#D4AF37]/70 hover:border-[#D4AF37] p-5 text-right space-y-2 transition-all cursor-pointer disabled:opacity-60"
              >
                <div className="w-10 h-10 rounded-xl bg-[#D4AF37]/20 border border-[#D4AF37]/60 flex items-center justify-center text-[#F3E5AB]">
                  <Globe className="w-5 h-5" />
                </div>
                <div className="text-base font-black text-[#F3E5AB]">عرض للجميع</div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  أي شخص يدخل المعرض يقدر يشوف الكتاب ويقرأه ويترك تعليقاً.
                </p>
              </button>

              <button
                type="button"
                disabled={updatingPrivacy}
                onClick={() => handlePickPrivacy('private')}
                className="rounded-2xl bg-[#0B1633] hover:bg-[#10204A] border-2 border-slate-600 hover:border-[#D4AF37] p-5 text-right space-y-2 transition-all cursor-pointer disabled:opacity-60"
              >
                <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-600 flex items-center justify-center text-slate-200">
                  <Lock className="w-5 h-5" />
                </div>
                <div className="text-base font-black text-white">خاص بي أنا</div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  محدش يشوفه غيرك أنت فقط داخل حسابك الشخصي.
                </p>
              </button>
            </div>

            {error && (
              <div className="rounded-xl bg-rose-950/60 border border-rose-500/60 px-3.5 py-2 text-xs text-rose-200 font-semibold">
                {error}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
