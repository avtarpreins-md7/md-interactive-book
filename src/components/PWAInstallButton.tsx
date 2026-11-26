import React, { useState } from 'react';
import { Download, Share, PlusSquare, Smartphone, X, CheckCircle2 } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'warm' | 'dark';
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'warm',
  className = '',
}) => {
  const { isInstalled, isIOS, promptInstall } = usePWAInstall();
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
      ? 'px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] via-[#E8C864] to-[#C89B2B] text-[#05070E] font-black text-xs shadow-[0_0_15px_rgba(212,175,55,0.3)] hover:brightness-105 active:scale-[0.98] transition-all flex items-center gap-1.5 cursor-pointer shrink-0'
      : 'px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#2E1E12] to-[#4B311B] border border-[#C89D54] text-[#F5D68E] font-extrabold text-xs shadow-sm hover:brightness-110 active:scale-[0.98] transition-all flex items-center gap-1.5 cursor-pointer shrink-0';

  return (
    <>
      {justInstalled ? (
        <div
          className={
            variant === 'dark'
              ? 'px-3 py-1.5 rounded-xl bg-emerald-950/70 border border-emerald-400/50 text-emerald-300 text-xs font-bold flex items-center gap-1.5'
              : 'px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-500/50 text-emerald-900 text-xs font-bold flex items-center gap-1.5'
          }
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>تم تثبيت معرض الكتب</span>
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
          className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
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
                    أضف التطبيق إلى شاشتك الرئيسية للوصول السريع بأيقونة المعرض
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
                    اضغط <strong className="text-[#F3E5AB]">إضافة</strong> ليظهر التطبيق باسم «معرض الكتب»
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-3 rounded-xl bg-[#0B1633]/80 border border-[#D4AF37]/25 p-4 text-sm">
                <div className="flex items-start gap-2.5 text-slate-100">
                  <Smartphone className="w-4 h-4 text-[#D4AF37] shrink-0 mt-1" />
                  <p className="leading-relaxed">
                    للتثبيت المباشر على هاتفك أو جهازك باسم <strong className="text-[#F3E5AB]">معرض الكتب</strong>:
                  </p>
                </div>
                <ul className="space-y-2 text-xs sm:text-sm text-slate-200 pr-2">
                  <li>1. افتح رابط التطبيق في نافذة متصفح Chrome أو Edge مستقلة.</li>
                  <li>2. اضغط على أيقونة التثبيت في شريط العنوان أو قائمة المتصفح (⋮).</li>
                  <li>
                    3. اختر <strong className="text-[#F3E5AB]">تثبيت التطبيق (Install)</strong> وسيظهر بأيقونة معرض الكتب الذهبية.
                  </li>
                </ul>
              </div>
            )}

            <button
              type="button"
              onClick={() => setGuideMode(null)}
              className="w-full py-2.5 rounded-xl bg-[#D4AF37] text-[#05070E] font-black text-sm hover:brightness-105 cursor-pointer"
            >
              حسناً، فهمت
            </button>
          </div>
        </div>
      )}
    </>
  );
};
