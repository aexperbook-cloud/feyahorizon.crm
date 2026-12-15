import React from 'react';
import { Mic, MicOff, PhoneCall, PhoneOff, X } from 'lucide-react';
import type { ActiveCallSession } from '../hooks/useAutoCallRecorder.ts';

interface ActiveCallBarProps {
  session: ActiveCallSession;
  callNote: string;
  onChangeNote: (val: string) => void;
  onToggleMute: () => void;
  onFinishAndSave: () => void;
  onCancel: () => void;
}

function formatTimer(sec: number): string {
  const mm = String(Math.floor(sec / 60)).padStart(2, '0');
  const ss = String(sec % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export const ActiveCallBar: React.FC<ActiveCallBarProps> = ({
  session,
  callNote,
  onChangeNote,
  onToggleMute,
  onFinishAndSave,
  onCancel,
}) => {
  const isRecording = session.status === 'recording';
  const isSaving = session.status === 'saving';

  return (
    <aside
      aria-label="Faol qo‘ng‘iroq yozuvi"
      className="fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] max-w-sm rounded-2xl border border-pink-200 dark:border-pink-900 bg-white dark:bg-[#22131B] shadow-xl p-4 space-y-3 no-print"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#9D174D] dark:text-pink-300">
            {isRecording ? (
              <Mic className="w-3.5 h-3.5 text-red-600 dark:text-red-400 shrink-0" />
            ) : (
              <PhoneCall className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>
              {isSaving
                ? 'Saqlanmoqda...'
                : isRecording
                  ? 'Avto-yozuv faol'
                  : session.status === 'manual_only'
                    ? 'Qo‘ng‘iroq faol (audio o‘chirilgan)'
                    : 'Qo‘ng‘iroq faol (mikrofon ruxsati yo‘q)'}
            </span>
            <span className="font-mono tabular-nums text-[#2B1622] dark:text-rose-50">
              {formatTimer(session.durationSeconds)}
            </span>
          </div>
          <div className="mt-1 text-sm font-bold text-[#2B1622] dark:text-rose-50 truncate">
            {session.customerName}
          </div>
          {session.customerPhone && (
            <div className="mt-0.5 flex items-center gap-2 text-xs">
              <span className="font-mono text-[#7D5A68] dark:text-pink-200/75">
                {session.customerPhone}
              </span>
              <a
                href={`tel:${session.customerPhone}`}
                className="text-[#9D174D] dark:text-pink-300 font-medium hover:underline"
              >
                Telefondan terish
              </a>
            </div>
          )}
        </div>

        <button
          type="button"
          aria-label="Qo‘ng‘iroqni bekor qilish"
          disabled={isSaving}
          onClick={onCancel}
          className="p-1.5 rounded-lg text-[#7D5A68] hover:bg-[#FCE7F3] dark:text-pink-200/75 dark:hover:bg-pink-950/50 disabled:opacity-40"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {session.transcript && (
        <div className="rounded-lg bg-[#FFF5F8] dark:bg-[#12090E] border border-pink-200/70 dark:border-pink-900/50 px-2.5 py-1.5 text-[11px] text-[#2B1622] dark:text-rose-100 max-h-14 overflow-y-auto">
          {session.transcript}
        </div>
      )}

      <div>
        <input
          type="text"
          aria-label="Qo‘ng‘iroq natijasi yoki qisqa izoh"
          value={callNote}
          onChange={(e) => onChangeNote(e.target.value)}
          placeholder="Suhbat natijasi / qisqa izoh..."
          disabled={isSaving}
          className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-[#FFF5F8] dark:bg-[#12090E] px-3 py-1.5 text-xs text-[#2B1622] dark:text-rose-50"
        />
      </div>

      <div className="flex items-center justify-between gap-2">
        {isRecording ? (
          <button
            type="button"
            disabled={isSaving}
            onClick={onToggleMute}
            className="inline-flex items-center gap-1.5 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-1.5 text-xs font-medium text-[#2B1622] dark:text-rose-100 hover:bg-[#FFF5F8] dark:hover:bg-pink-950/40"
          >
            {session.muted ? <MicOff className="w-3.5 h-3.5 text-red-600" /> : <Mic className="w-3.5 h-3.5" />}
            {session.muted ? 'Ovoz yoqish' : 'Mikrofon o‘chirish'}
          </button>
        ) : (
          <span className="text-[11px] text-[#7D5A68] dark:text-pink-200/75">
            Super Admin arxiviga tushadi
          </span>
        )}

        <button
          type="button"
          disabled={isSaving}
          onClick={onFinishAndSave}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
        >
          <PhoneOff className="w-3.5 h-3.5" />
          {isSaving ? 'Saqlanmoqda...' : 'Tugatish va saqlash'}
        </button>
      </div>
    </aside>
  );
};
