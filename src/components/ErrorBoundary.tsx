import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Kutilmagan xatolik yuz berdi' };
  }

  componentDidCatch(error: Error) {
    console.error('UI ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#FFEBF3] dark:bg-[#180D13] p-6">
          <div className="max-w-md w-full bg-white dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60 rounded-xl p-6 text-center">
            <h2 className="text-lg font-semibold text-[#2B1622] dark:text-rose-50">
              Tizimda xatolik yuz berdi
            </h2>
            <p className="mt-2 text-sm text-[#7D5A68] dark:text-pink-200/75 break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 px-4 py-2 text-sm font-medium rounded-lg bg-[#C94A7C] hover:bg-[#B03968] text-white transition"
            >
              Sahifani yangilash
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
