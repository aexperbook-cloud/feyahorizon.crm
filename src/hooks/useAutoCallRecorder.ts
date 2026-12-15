import { useCallback, useEffect, useRef, useState } from 'react';
import { readApiJson } from '../lib/crmRules.ts';
import type { BusinessModule } from '../types/crm.ts';

export interface CallTarget {
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  module?: BusinessModule;
  direction?: 'inbound' | 'outbound';
  threadId?: string;
}

export interface ActiveCallSession extends CallTarget {
  status: 'recording' | 'mic_unavailable' | 'manual_only' | 'saving';
  durationSeconds: number;
  muted: boolean;
  transcript: string;
  startedAt: string;
}

interface UseAutoCallRecorderOptions {
  autoRecordEnabled: boolean;
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
  onSaved: () => Promise<void>;
  notify: (type: 'success' | 'error', message: string) => void;
}

type SpeechRecognitionCtor = new () => {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { resultIndex?: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

export function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // Check next candidate
    }
  }
  return '';
}

export function useAutoCallRecorder({
  autoRecordEnabled,
  apiFetch,
  onSaved,
  notify,
}: UseAutoCallRecorderOptions) {
  const [session, setSession] = useState<ActiveCallSession | null>(null);
  const [callNote, setCallNote] = useState('');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const mimeTypeRef = useRef<string>('audio/webm');
  const timerRef = useRef<number | null>(null);
  const recognitionRef = useRef<InstanceType<SpeechRecognitionCtor> | null>(null);
  const shouldKeepRecognitionRef = useRef<boolean>(false);
  const sessionRef = useRef<ActiveCallSession | null>(null);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const cleanupHardware = useCallback(() => {
    shouldKeepRecognitionRef.current = false;
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    mediaRecorderRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      cleanupHardware();
    };
  }, [cleanupHardware]);

  const startAutoCall = useCallback(
    async (target: CallTarget) => {
      if (sessionRef.current) {
        notify('error', 'Avval joriy qo‘ng‘iroqni yakunlang');
        return;
      }

      const cleanTarget: ActiveCallSession = {
        customerId: target.customerId,
        customerName: target.customerName.trim() || target.customerPhone || 'Mijoz',
        customerPhone: target.customerPhone?.trim() || undefined,
        module: target.module || 'comms',
        direction: target.direction || 'outbound',
        threadId: target.threadId,
        status: autoRecordEnabled ? 'recording' : 'manual_only',
        durationSeconds: 0,
        muted: false,
        transcript: '',
        startedAt: new Date().toISOString(),
      };

      setCallNote('');
      chunksRef.current = [];
      setSession(cleanTarget);

      timerRef.current = window.setInterval(() => {
        setSession((prev) => (prev ? { ...prev, durationSeconds: prev.durationSeconds + 1 } : null));
      }, 1000);

      if (!autoRecordEnabled) {
        return;
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
        setSession((prev) => (prev ? { ...prev, status: 'mic_unavailable' } : null));
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;

        const preferredMime = pickSupportedAudioMimeType();
        mimeTypeRef.current = preferredMime || 'audio/webm';

        const recorder = preferredMime
          ? new MediaRecorder(stream, { mimeType: preferredMime })
          : new MediaRecorder(stream);

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            chunksRef.current.push(ev.data);
          }
        };
        mediaRecorderRef.current = recorder;
        recorder.start(250);

        const win = window as unknown as {
          SpeechRecognition?: SpeechRecognitionCtor;
          webkitSpeechRecognition?: SpeechRecognitionCtor;
        };
        const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
        if (SpeechCtor) {
          try {
            const recog = new SpeechCtor();
            recog.lang = 'uz-UZ';
            recog.continuous = true;
            recog.interimResults = false;
            shouldKeepRecognitionRef.current = true;
            recog.onresult = (ev) => {
              const startIdx = typeof ev.resultIndex === 'number' ? ev.resultIndex : 0;
              let collected = '';
              for (let i = startIdx; i < ev.results.length; i += 1) {
                const seg = ev.results[i];
                if (seg.isFinal && seg[0]?.transcript) {
                  collected += `${seg[0].transcript.trim()} `;
                }
              }
              if (collected.trim()) {
                setSession((prev) =>
                  prev
                    ? { ...prev, transcript: [prev.transcript, collected.trim()].filter(Boolean).join(' ') }
                    : null,
                );
              }
            };
            recog.onerror = () => {};
            recog.onend = () => {
              if (shouldKeepRecognitionRef.current && sessionRef.current?.status === 'recording') {
                try {
                  recog.start();
                } catch {
                  shouldKeepRecognitionRef.current = false;
                }
              }
            };
            recog.start();
            recognitionRef.current = recog;
          } catch {
            // Optional transcript fallback
          }
        }
      } catch {
        setSession((prev) => (prev ? { ...prev, status: 'mic_unavailable' } : null));
      }
    },
    [autoRecordEnabled, notify],
  );

  const toggleMute = useCallback(() => {
    setSession((prev) => {
      if (!prev) return null;
      const nextMuted = !prev.muted;
      if (streamRef.current) {
        for (const track of streamRef.current.getAudioTracks()) {
          track.enabled = !nextMuted;
        }
      }
      return { ...prev, muted: nextMuted };
    });
  }, []);

  const stopRecorderAndGetDataUrl = useCallback(async (): Promise<string> => {
    const rec = mediaRecorderRef.current;
    if (!rec || rec.state === 'inactive') {
      if (chunksRef.current.length === 0) return '';
      const fallbackBlob = new Blob(chunksRef.current, { type: mimeTypeRef.current });
      if (fallbackBlob.size === 0) return '';
      return new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => resolve('');
        reader.readAsDataURL(fallbackBlob);
      });
    }

    return new Promise<string>((resolve) => {
      let settled = false;
      const finish = (val: string) => {
        if (settled) return;
        settled = true;
        resolve(val);
      };
      const timeoutId = window.setTimeout(() => finish(''), 3000);

      rec.onstop = () => {
        window.clearTimeout(timeoutId);
        if (chunksRef.current.length === 0) {
          finish('');
          return;
        }
        const blobType = rec.mimeType || mimeTypeRef.current || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: blobType });
        if (blob.size === 0) {
          finish('');
          return;
        }
        const reader = new FileReader();
        reader.onload = () => finish(String(reader.result || ''));
        reader.onerror = () => finish('');
        reader.readAsDataURL(blob);
      };

      try {
        if (typeof rec.requestData === 'function') {
          try {
            rec.requestData();
          } catch {
            // Ignore requestData errors if already flushing
          }
        }
        rec.stop();
      } catch {
        window.clearTimeout(timeoutId);
        finish('');
      }
    });
  }, []);

  const finishAndSaveCall = useCallback(async () => {
    const active = sessionRef.current;
    if (!active || active.status === 'saving') return;

    setSession((prev) => (prev ? { ...prev, status: 'saving' } : null));
    const audioDataUrl = await stopRecorderAndGetDataUrl();
    cleanupHardware();

    try {
      let uploadedAudioUrl = '';
      if (audioDataUrl) {
        const upResp = await apiFetch('/api/crm/upload-audio', {
          method: 'POST',
          body: JSON.stringify({ dataUrl: audioDataUrl }),
        });
        const upParsed = await readApiJson<{ url?: string }>(upResp);
        if (upParsed.ok && upParsed.data.url) {
          uploadedAudioUrl = upParsed.data.url;
        }
      }

      const combinedStaffText = [
        callNote.trim(),
        active.transcript.trim() ? `Avto-matn: ${active.transcript.trim()}` : '',
      ]
        .filter(Boolean)
        .join(' · ');

      const resp = await apiFetch('/api/crm/voice-recordings', {
        method: 'POST',
        body: JSON.stringify({
          customerId: active.customerId,
          customerName: active.customerName,
          customerPhone: active.customerPhone,
          speakerType: 'both',
          businessModule: active.module || 'comms',
          channel: 'phone_call',
          direction: active.direction || 'outbound',
          callOutcome: uploadedAudioUrl ? 'Avtomatik yozib olindi' : 'Qo‘ng‘iroq qayd etildi',
          audioUrl: uploadedAudioUrl,
          durationSeconds: active.durationSeconds,
          staffText: combinedStaffText || undefined,
          threadId: active.threadId,
        }),
      });
      const parsed = await readApiJson(resp);
      if (!parsed.ok) {
        notify('error', parsed.error || 'Qo‘ng‘iroq yozuvi saqlanmadi');
      } else {
        notify(
          'success',
          uploadedAudioUrl
            ? 'Qo‘ng‘iroq avtomatik yozib olindi va Super Admin arxiviga saqlandi'
            : 'Qo‘ng‘iroq jurnali saqlandi',
        );
        await onSaved();
      }
    } finally {
      setSession(null);
      setCallNote('');
      chunksRef.current = [];
    }
  }, [apiFetch, callNote, cleanupHardware, notify, onSaved, stopRecorderAndGetDataUrl]);

  const cancelCall = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        // Ignore
      }
    }
    cleanupHardware();
    setSession(null);
    setCallNote('');
    chunksRef.current = [];
  }, [cleanupHardware]);

  return {
    session,
    callNote,
    setCallNote,
    startAutoCall,
    toggleMute,
    finishAndSaveCall,
    cancelCall,
  };
}
