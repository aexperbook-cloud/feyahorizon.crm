import React, { useState } from 'react';
import { Download, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall.ts';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-2 rounded-lg border border-pink-200 bg-[#FCE7F3] px-3 py-1.5 text-xs font-medium text-[#9D174D] dark:border-pink-900 dark:bg-pink-950/40 dark:text-pink-200 hover:bg-pink-200/70 dark:hover:bg-pink-900/50 transition whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5" />
        Ilovani o‘rnatish
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-2 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-1.5 text-xs font-medium text-[#2B1622] dark:text-rose-50 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/40 transition whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          Ekranga qo‘shish
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-rose-950/25 backdrop-blur-xs p-4">
            <div className="w-full max-w-sm rounded-xl bg-white dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60 p-6">
              <h3 className="text-base font-semibold text-[#2B1622] dark:text-rose-50">
                iPhone / iPad ga o‘rnatish
              </h3>
              <p className="mt-2 text-sm text-[#7D5A68] dark:text-pink-200/75 leading-relaxed">
                1. Safari pastki panelidan <strong>Share (Ulashish)</strong> tugmasini bosing.
                <br />
                2. Pastga suring va <strong>Add to Home Screen</strong> bandini tanlang.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-lg bg-[#C94A7C] hover:bg-[#B03968] py-2 text-sm font-medium text-white"
              >
                Yopish
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-[#FFF0F5] dark:bg-[#22131B] px-3.5 py-2 text-xs font-semibold text-[#9D174D] dark:text-pink-200 border border-pink-300 dark:border-pink-800 shadow-lg"
    >
      <WifiOff className="w-4 h-4" />
      Oflayn rejim — internet aloqasi uzilgan
    </div>
  );
};
