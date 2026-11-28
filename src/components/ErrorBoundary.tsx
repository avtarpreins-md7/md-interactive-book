import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const raw = error instanceof Error ? error.message : String(error);
    return { hasError: true, message: raw };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="min-h-screen bg-[#05070E] text-white flex items-center justify-center p-6"
        >
          <div className="max-w-md w-full rounded-2xl bg-[#070B17] border border-[#D4AF37]/50 p-6 text-center space-y-4">
            <AlertTriangle className="w-10 h-10 text-[#D4AF37] mx-auto" />
            <h2 className="text-lg font-black text-[#F3E5AB]">حدث خطأ غير متوقع</h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              يرجى إعادة المحاولة. إذا تكررت المشكلة تأكد من اتصالك بالإنترنت وصلاحيات الحساب.
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="px-5 py-2.5 rounded-xl bg-[#D4AF37] text-[#05070E] font-black text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>إعادة المحاولة</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
