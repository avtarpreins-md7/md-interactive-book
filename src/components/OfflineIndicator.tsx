import React, { useState, useEffect } from 'react';
import { WifiOff } from 'lucide-react';

export const OfflineIndicator: React.FC = () => {
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  useEffect(() => {
    const goOffline = () => setIsOffline(true);
    const goOnline = () => setIsOffline(false);

    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, []);

  if (!isOffline) return null;

  return (
    <div
      dir="rtl"
      className="fixed bottom-4 left-4 z-[90] flex items-center gap-2 rounded-xl bg-[#070B17] border border-[#D4AF37]/60 text-[#F3E5AB] px-3.5 py-2 text-xs font-bold shadow-xl"
    >
      <WifiOff className="w-4 h-4 text-[#D4AF37] shrink-0" />
      <span>وضع عدم الاتصال · معرض الكتب</span>
    </div>
  );
};
