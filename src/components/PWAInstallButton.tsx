import React, { useState } from 'react';
import { Download, Share, PlusSquare, Smartphone, X, CheckCircle2, ExternalLink } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'warm' | 'dark';
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'dark',
  className = '',
}) => {
  const { isInstalled, isIOS, isInIframe, promptInstall } = usePWAInstall();
  const [guideMode, setGuideMode] = useState<'ios' | 'manual' | null>(null);
  const [justInstalled, setJustInstalled] = useState(false);

  if (isInstalled && !justInstalled) return null;

  const handleInstallClick = async () => {
    const result = await promptInstall();
    if (result === 'accepted') {
      setJustInstalled(true);
    } else if (result === 'ios') {
      setGuideMode('ios');
    } else if (result === 'manual') {
      setGuideMode('manual');
    }
  };

  const buttonClasses =
    variant === 'dark'
      ? 'px-2.5 py-1.5 sm:px-3 sm:py-1.5 rounded-lg bg-gradient-to-r from-[#D4AF37] via-[#E8C864] to-[#C89B2B] text-[#05070E] font-black text-[11px] sm:text-xs shadow-sm hover:brightness-105 active:scale-[0.98] transition-all flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0'
      : 'px-2.5 py-1.5 sm:px-3 sm:py-1.5 rounded-lg bg-gradient-to-r from-[#2E1E12] to-[#4B311B] border border-[#C89D54] text-[#F5D68E] font-extrabold text-[11px] sm:text-xs shadow-sm hover:brightness-110 active:scale-[0.98] transition-all flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0';

  const currentUrl = typeof window !== 'undefined' ? window.location.href : '/';

  return (
    <>
      {justInstalled ? (
        <div className="px-2.5 py-1.5 rounded-lg bg-emerald-950/70 border border-emerald-400/50 text-emerald-300 text-[11px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>تم التثبيت</span>
        </div>
      ) : (
        <button
          type="button"
          onClick={handleInstallClick}
          className={`${buttonClasses} ${className}`}
          aria-label="تثبيت تطبيق معرض الكتب الآن"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>تثبيت الآن</span>
        </button>
      )}

      {guideMode && (
        <div
          dir="rtl"
          className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setGuideMode(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#070B17] border-2 border-[#D4AF37]/70 text-white p-5 sm:p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="أيقونة معرض الكتب"
                  className="w-14 h-14 rounded-2xl border border-[#D4AF37]/70 shadow-md shrink-0"
                />
                <div>
                  <h3 className="text-lg font-black text-[#F3E5AB]">تثبيت تطبيق «معرض الكتب»</h3>
                  <p className="text-xs text-slate-300">
                    سيظهر التطبيق على شاشتك الرئيسية بأيقونة المعرض الذهبية
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideMode(null)}
                className="p-1.5 rounded-lg bg-[#0B1633] text-slate-300 hover:text-white cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {guideMode === 'ios' || isIOS ? (
              <div className="space-y-3 rounded-xl bg-[#0B1633]/80 border border-[#D4AF37]/25 p-4 text-sm">
                <div className="flex items-center gap-2.5 text-slate-100">
                  <span className="w-6 h-6 rounded-full bg-[#D4AF37] text-[#05070E] font-black text-xs flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span className="flex items-center gap-1.5 flex-wrap">
                    اضغط على زر المشاركة
                    <Share className="w-4 h-4 text-[#F3E5AB] inline" />
                    في شريط متصفح Safari
                  </span>
                </div>
                <div className="flex items-center gap-2.5 text-slate-100">
                  <span className="w-6 h-6 rounded-full bg-[#D4AF37] text-[#05070E] font-black text-xs flex items-center justify-center shrink-0">
                    2
                  </span>
                  <span className="flex items-center gap-1.5 flex-wrap">
                    اختر <strong className="text-[#F3E5AB]">إضافة إلى الشاشة الرئيسية</strong>
                    <PlusSquare className="w-4 h-4 text-[#F3E5AB] inline" />
                  </span>
                </div>
                <div className="flex items-center gap-2.5 text-slate-100">
                  <span className="w-6 h-6 rounded-full bg-[#D4AF37] text-[#05070E] font-black text-xs flex items-center justify-center shrink-0">
                    3
                  </span>
                  <span>
                    اضغط <strong className="text-[#F3E5AB]">إضافة</strong> ليتم التثبيت باسم «معرض الكتب»
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-3 rounded-xl bg-[#0B1633]/80 border border-[#D4AF37]/25 p-4 text-sm">
                <div className="flex items-start gap-2.5 text-slate-100">
                  <Smartphone className="w-4 h-4 text-[#D4AF37] shrink-0 mt-1" />
                  <p className="leading-relaxed text-xs sm:text-sm">
                    {isInIframe
                      ? 'المتصفح يمنع نافذة التثبيت المباشر من داخل إطار المعاينة. افتح التطبيق في نافذة مستقلة ثم اضغط «تثبيت الآن» للتثبيت الفوري:'
                      : 'اضغط على قائمة المتصفح (⋮) ثم اختر «تثبيت التطبيق / Install معرض الكتب» أو أيقونة التثبيت في شريط العنوان.'}
                  </p>
                </div>

                {isInIframe && (
                  <a
                    href={currentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C89B2B] text-[#05070E] font-black text-xs flex items-center justify-center gap-2 hover:brightness-105"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>فتح التطبيق في نافذة مستقلة للتثبيت</span>
                  </a>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setGuideMode(null)}
              className="w-full py-2.5 rounded-xl bg-[#0B1633] border border-slate-700 text-slate-200 font-bold text-sm hover:border-[#D4AF37] cursor-pointer"
            >
              إغلاق
            </button>
          </div>
        </div>
      )}
    </>
  );
};
