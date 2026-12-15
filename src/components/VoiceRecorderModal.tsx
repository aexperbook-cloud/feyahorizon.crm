import React, { useEffect, useRef, useState } from 'react';
import { Mic, RotateCcw, Sparkles, Square, Upload, X } from 'lucide-react';
import { pickSupportedAudioMimeType } from '../hooks/useAutoCallRecorder.ts';
import { readApiJson } from '../lib/crmRules.ts';
import type { BusinessModule, CrmDatabaseState, StaffUser } from '../types/crm.ts';

interface VoiceRecorderModalProps {
  data: CrmDatabaseState;
  currentUser: StaffUser;
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
  onSaved: () => Promise<void>;
  onClose: () => void;
  notify: (type: 'success' | 'error', message: string) => void;
  initialCustomerId?: string;
  initialThreadId?: string;
  initialCustomerName?: string;
}

type SpeechRecognitionCtor = new () => {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { resultIndex?: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

export const VoiceRecorderModal: React.FC<VoiceRecorderModalProps> = ({
  data,
  currentUser,
  apiFetch,
  onSaved,
  onClose,
  notify,
  initialCustomerId = '',
  initialThreadId,
  initialCustomerName = '',
}) => {
  const [customerId, setCustomerId] = useState(initialCustomerId);
  const [customCustomerName, setCustomCustomerName] = useState(initialCustomerName);
  const [customCustomerPhone, setCustomCustomerPhone] = useState('');
  const [staffId, setStaffId] = useState(currentUser.id);
  const [speakerType, setSpeakerType] = useState<'both' | 'client' | 'staff'>('both');
  const [businessModule, setBusinessModule] = useState<BusinessModule>(
    currentUser.assignedModule === 'all' ? 'comms' : currentUser.assignedModule,
  );
  const [clientText, setClientText] = useState('');
  const [staffText, setStaffText] = useState('');

  const [recording, setRecording] = useState(false);
  const [dictating, setDictating] = useState(false);
  const [dictationTarget, setDictationTarget] = useState<'client' | 'staff'>('client');
  const [dictationLang, setDictationLang] = useState<'uz-UZ' | 'ru-RU'>('uz-UZ');
  const [seconds, setSeconds] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [audioDataUrl, setAudioDataUrl] = useState('');
  const [audioPreviewUrl, setAudioPreviewUrl] = useState('');
  const [audioError, setAudioError] = useState('');
  const [transcribing, setTranscribing] = useState(false);
  const [channel, setChannel] = useState<
    'mic_recording' | 'audio_upload' | 'phone_call' | 'telegram_text' | 'instagram_text'
  >('mic_recording');
  const [callOutcome, setCallOutcome] = useState<string>('Muvaffaqiyatli yakunlandi');
  const [submitting, setSubmitting] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const mimeTypeRef = useRef<string>('audio/webm');
  const timerRef = useRef<number | null>(null);
  const meterRafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const previewObjectUrlRef = useRef<string>('');
  const recognitionRef = useRef<InstanceType<SpeechRecognitionCtor> | null>(null);
  const keepDictatingRef = useRef<boolean>(false);
  const dictationTargetRef = useRef<'client' | 'staff'>('client');
  const pendingAudioPromiseRef = useRef<Promise<string> | null>(null);

  useEffect(() => {
    dictationTargetRef.current = dictationTarget;
  }, [dictationTarget]);

  const stopMeter = () => {
    if (meterRafRef.current) {
      window.cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setAudioLevel(0);
  };

  const replacePreviewUrl = (nextUrl: string, isObjectUrl = false) => {
    if (previewObjectUrlRef.current) {
      URL.revokeObjectURL(previewObjectUrlRef.current);
      previewObjectUrlRef.current = '';
    }
    if (isObjectUrl && nextUrl) {
      previewObjectUrlRef.current = nextUrl;
    }
    setAudioPreviewUrl(nextUrl);
  };

  const stopDictation = () => {
    keepDictatingRef.current = false;
    setDictating(false);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      keepDictatingRef.current = false;
      if (timerRef.current) window.clearInterval(timerRef.current);
      stopMeter();
      if (previewObjectUrlRef.current) {
        URL.revokeObjectURL(previewObjectUrlRef.current);
        previewObjectUrlRef.current = '';
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.onend = null;
          recognitionRef.current.stop();
        } catch {
          // Ignore
        }
      }
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) track.stop();
      }
    };
  }, []);

  const readBlobAsDataUrl = (blob: Blob): Promise<string> => {
    return new Promise((resolve) => {
      if (!blob || blob.size === 0) {
        resolve('');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => resolve('');
      reader.readAsDataURL(blob);
    });
  };

  const startMicRecording = async () => {
    setAudioError('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      setAudioError('Brauzeringiz jonli mikrofon yozuvini qo‘llab-quvvatlamaydi. Pastdan audio fayl yuklashingiz yoki matn yozishingiz mumkin.');
      notify('error', 'Mikrofon yozuvi qo‘llab-quvvatlanmaydi');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = pickSupportedAudioMimeType();
      mimeTypeRef.current = mimeType || 'audio/webm';
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      chunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      // Live WebAudio level meter
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          audioCtxRef.current = ctx;
          const dataArr = new Uint8Array(analyser.frequencyBinCount);
          const updateMeter = () => {
            if (!audioCtxRef.current) return;
            analyser.getByteFrequencyData(dataArr);
            let sum = 0;
            for (let i = 0; i < dataArr.length; i += 1) sum += dataArr[i];
            const avg = sum / dataArr.length;
            setAudioLevel(Math.min(100, Math.round((avg / 96) * 100)));
            meterRafRef.current = window.requestAnimationFrame(updateMeter);
          };
          meterRafRef.current = window.requestAnimationFrame(updateMeter);
        }
      } catch {
        // Optional meter fallback
      }

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setSeconds(0);
      setAudioDataUrl('');
      replacePreviewUrl('');
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        setSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      const errName = (err as { name?: string })?.name || '';
      let msg = 'Mikrofonga ruxsat berilmadi yoki mikrofon ulanmagan. Matn yozish yoki audio fayl yuklash 100% ishlaydi.';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError' || errName === 'SecurityError') {
        msg = 'Mikrofon ruxsati bloklangan. Brauzer manzil satridagi qulf belgisidan mikrofon ruxsatini yoqing yoki ilovani alohida oynada oching.';
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        msg = 'Ulangan mikrofon topilmadi. Audio fayl yuklashingiz yoki pastga matn yozishingiz mumkin.';
      } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
        msg = 'Mikrofon boshqa dastur tomonidan band qilingan. Uni yopib qayta urining.';
      }
      setAudioError(msg);
      notify('error', 'Mikrofonni ishga tushirib bo‘lmadi');
    }
  };

  const stopMicRecordingAsync = (): Promise<string> => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    stopMeter();
    setRecording(false);

    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === 'inactive') {
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) track.stop();
        streamRef.current = null;
      }
      return Promise.resolve(audioDataUrl);
    }

    const promise = new Promise<string>((resolve) => {
      let settled = false;
      const finish = (val: string, blob?: Blob) => {
        if (settled) return;
        settled = true;
        if (streamRef.current) {
          for (const track of streamRef.current.getTracks()) track.stop();
          streamRef.current = null;
        }
        mediaRecorderRef.current = null;
        if (val) {
          setAudioDataUrl(val);
          if (blob && blob.size > 0) {
            replacePreviewUrl(URL.createObjectURL(blob), true);
          } else {
            replacePreviewUrl(val);
          }
          setChannel('mic_recording');
          setAudioError('');
        } else {
          setAudioError('Audio ma’lumot yozib olinmadi. Qayta urinib ko‘ring yoki matn kiriting.');
        }
        resolve(val);
      };

      const timeoutId = window.setTimeout(() => finish(''), 3000);

      recorder.onstop = async () => {
        window.clearTimeout(timeoutId);
        const blobType = recorder.mimeType || mimeTypeRef.current || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: blobType });
        const dataUrl = await readBlobAsDataUrl(blob);
        finish(dataUrl, blob);
      };

      try {
        if (typeof recorder.requestData === 'function') {
          try {
            recorder.requestData();
          } catch {
            // Ignore flush error
          }
        }
        recorder.stop();
      } catch {
        window.clearTimeout(timeoutId);
        finish('');
      }
    });

    pendingAudioPromiseRef.current = promise;
    return promise;
  };

  const toggleLiveDictation = () => {
    setAudioError('');
    if (dictating) {
      stopDictation();
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechCtor) {
      setAudioError('Brauzeringizda jonli ovoz-matn diktovkasi mavjud emas — mikrofondan yozib «Audio → Matn (AI)» tugmasini bosing.');
      notify('error', 'Jonli diktovka ushbu brauzerda mavjud emas');
      return;
    }

    try {
      const recog = new SpeechCtor();
      recog.lang = dictationLang;
      recog.continuous = true;
      recog.interimResults = false;
      keepDictatingRef.current = true;
      setDictating(true);

      recog.onresult = (ev) => {
        const startIdx = typeof ev.resultIndex === 'number' ? ev.resultIndex : 0;
        let collected = '';
        for (let i = startIdx; i < ev.results.length; i += 1) {
          const seg = ev.results[i];
          if (seg.isFinal && seg[0]?.transcript) {
            collected += `${seg[0].transcript.trim()} `;
          }
        }
        const clean = collected.trim();
        if (!clean) return;
        if (dictationTargetRef.current === 'client') {
          setClientText((prev) => [prev.trim(), clean].filter(Boolean).join(' '));
        } else {
          setStaffText((prev) => [prev.trim(), clean].filter(Boolean).join(' '));
        }
      };

      recog.onerror = (ev) => {
        const code = ev?.error || '';
        if (code === 'no-speech') return;
        keepDictatingRef.current = false;
        setDictating(false);
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setAudioError('Mikrofon orqali diktovkaga ruxsat berilmadi.');
        } else if (code === 'language-not-supported') {
          setAudioError('Brauzer ushbu til diktovkasini qo‘llamadi — RU tilini sinang yoki «Mikrofondan yozish» + «Audio → Matn (AI)» dan foydalaning.');
        } else if (code === 'audio-capture') {
          setAudioError('Diktovka uchun mikrofon topilmadi.');
        } else if (code === 'network') {
          setAudioError('Jonli diktovka tarmoqqa ulana olmadi — audio yozib «Audio → Matn (AI)» ni bosing.');
        }
      };

      recog.onend = () => {
        if (keepDictatingRef.current) {
          try {
            recog.start();
          } catch {
            keepDictatingRef.current = false;
            setDictating(false);
          }
        }
      };

      recog.start();
      recognitionRef.current = recog;
    } catch {
      keepDictatingRef.current = false;
      setDictating(false);
      setAudioError('Jonli diktovkani ishga tushirib bo‘lmadi. Audio yozib «Audio → Matn (AI)» yoki matn maydonidan foydalaning.');
    }
  };

  const handleAudioFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAudioError('');
    if (file.size > 15 * 1024 * 1024) {
      setAudioError('Audio fayl hajmi 15 MB dan kichik bo‘lishi kerak');
      notify('error', 'Audio fayl 15 MB dan kichik bo‘lishi kerak');
      return;
    }
    const objUrl = URL.createObjectURL(file);
    replacePreviewUrl(objUrl, true);
    const readPromise = readBlobAsDataUrl(file).then((result) => {
      if (!result) {
        setAudioError('Audio faylni o‘qib bo‘lmadi');
        return '';
      }
      setAudioDataUrl(result);
      setChannel('audio_upload');
      return result;
    });
    pendingAudioPromiseRef.current = readPromise;
  };

  const handleClearAudio = () => {
    setAudioDataUrl('');
    replacePreviewUrl('');
    setSeconds(0);
    setAudioError('');
    chunksRef.current = [];
  };

  const handleAiTranscribe = async () => {
    let resolvedDataUrl = audioDataUrl;
    if (!resolvedDataUrl && pendingAudioPromiseRef.current) {
      resolvedDataUrl = await pendingAudioPromiseRef.current;
    }
    if (!resolvedDataUrl) {
      notify('error', 'Avval ovoz yozing yoki audio fayl yuklang');
      return;
    }
    setTranscribing(true);
    try {
      const resp = await apiFetch('/api/smartcrm/transcribe-audio', {
        method: 'POST',
        body: JSON.stringify({
          dataUrl: resolvedDataUrl,
          languageHint: dictationLang === 'ru-RU' ? 'ru' : 'uz',
        }),
      });
      const parsed = await readApiJson<{ transcript?: string }>(resp);
      if (!parsed.ok || !parsed.data.transcript) {
        notify('error', parsed.error || 'Transkripsiya qilib bo‘lmadi');
        return;
      }
      if (dictationTarget === 'client') {
        setClientText((prev) => [prev.trim(), parsed.data.transcript!].filter(Boolean).join('\n'));
      } else {
        setStaffText((prev) => [prev.trim(), parsed.data.transcript!].filter(Boolean).join('\n'));
      }
      notify('success', 'Audio matnga muvaffaqiyatli o‘girildi');
    } finally {
      setTranscribing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    stopDictation();

    let finalAudioDataUrl = audioDataUrl;
    if (recording) {
      finalAudioDataUrl = await stopMicRecordingAsync();
    } else if (!finalAudioDataUrl && pendingAudioPromiseRef.current) {
      finalAudioDataUrl = await pendingAudioPromiseRef.current;
    }

    const selectedCustomer = data.customers.find((c) => c.id === customerId);
    const resolvedName = selectedCustomer?.fullName || customCustomerName.trim();
    if (!resolvedName) {
      notify('error', 'Mijozni tanlang yoki ismini kiriting');
      return;
    }
    if (!finalAudioDataUrl && !clientText.trim() && !staffText.trim()) {
      notify('error', 'Ovoz yozib oling, audio fayl yuklang yoki muloqot matnini kiriting');
      return;
    }

    setSubmitting(true);
    try {
      let uploadedAudioUrl = '';
      if (finalAudioDataUrl) {
        const upResp = await apiFetch('/api/crm/upload-audio', {
          method: 'POST',
          body: JSON.stringify({ dataUrl: finalAudioDataUrl }),
        });
        const upParsed = await readApiJson<{ url?: string }>(upResp);
        if (!upParsed.ok || !upParsed.data.url) {
          notify('error', upParsed.error || 'Audio fayl yuklanmadi');
          return;
        }
        uploadedAudioUrl = upParsed.data.url;
      }

      const resp = await apiFetch('/api/crm/voice-recordings', {
        method: 'POST',
        body: JSON.stringify({
          customerId: customerId || undefined,
          customerName: resolvedName,
          customerPhone: customCustomerPhone || undefined,
          staffId: currentUser.role === 'super_admin' ? staffId : currentUser.id,
          speakerType,
          businessModule,
          channel,
          callOutcome,
          audioUrl: uploadedAudioUrl,
          durationSeconds: seconds,
          clientText: clientText.trim() || undefined,
          staffText: staffText.trim() || undefined,
          threadId: initialThreadId,
        }),
      });
      const parsed = await readApiJson(resp);
      if (!parsed.ok) {
        notify('error', parsed.error || 'Ovozli yozuv saqlanmadi');
        return;
      }
      notify('success', 'Muloqot yozuvi saqlandi — endi «AI Tahlil» tugmasi orqali baholashingiz mumkin');
      await onSaved();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const formatDuration = (sec: number) => {
    const mm = String(Math.floor(sec / 60)).padStart(2, '0');
    const ss = String(sec % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-rose-950/25 backdrop-blur-xs p-4 overflow-y-auto">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#22131B] border border-pink-200 dark:border-pink-900/60 p-6 space-y-4 my-8"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-display font-bold text-[#2B1622] dark:text-rose-50">
              Ovoz yozish va Matnli muloqot qaydi
            </h2>
            <p className="text-xs text-[#7D5A68] dark:text-pink-200/75 mt-0.5">
              Audio yozuv, jonli diktovka va matn saqlanadi — sotuvchi, ROP va biznes egasi AI tahlilini ko‘ra oladi
            </p>
          </div>
          <button
            type="button"
            aria-label="Oynani yopish"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#7D5A68] hover:bg-[#FCE7F3] dark:text-pink-200/75 dark:hover:bg-pink-950/50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="voice-customer" className="block text-xs font-medium text-[#2B1622] dark:text-rose-100 mb-1">
              Mijoz (bazadan)
            </label>
            <select
              id="voice-customer"
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
            >
              <option value="">Yangi / Ro‘yxatdan tashqari mijoz</option>
              {data.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.fullName} ({c.phone})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="voice-speaker" className="block text-xs font-medium text-[#2B1622] dark:text-rose-100 mb-1">
              Yozuv turi
            </label>
            <select
              id="voice-speaker"
              value={speakerType}
              onChange={(e) => setSpeakerType(e.target.value as 'both' | 'client' | 'staff')}
              className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
            >
              <option value="both">Mijoz + Ishchi suhbati</option>
              <option value="client">Faqat mijoz ovozi / murojaati</option>
              <option value="staff">Faqat ishchi ovozi / javobi</option>
            </select>
          </div>
        </div>

        {!customerId && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="voice-cname" className="block text-xs font-medium text-[#2B1622] dark:text-rose-100 mb-1">
                Mijoz ismi-familiyasi
              </label>
              <input
                id="voice-cname"
                type="text"
                required={!customerId}
                value={customCustomerName}
                onChange={(e) => setCustomCustomerName(e.target.value)}
                placeholder="Masalan: Aziza Karimova"
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
              />
            </div>
            <div>
              <label htmlFor="voice-cphone" className="block text-xs font-medium text-[#2B1622] dark:text-rose-100 mb-1">
                Telefon raqami (ixtiyoriy)
              </label>
              <input
                id="voice-cphone"
                type="text"
                value={customCustomerPhone}
                onChange={(e) => setCustomCustomerPhone(e.target.value)}
                placeholder="+99890..."
                className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm font-mono text-[#2B1622] dark:text-rose-50"
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="voice-staff" className="block text-xs font-medium text-[#2B1622] dark:text-rose-100 mb-1">
              Mas’ul ishchi
            </label>
            <select
              id="voice-staff"
              value={staffId}
              disabled={currentUser.role !== 'super_admin'}
              onChange={(e) => setStaffId(e.target.value)}
              className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50 disabled:opacity-70"
            >
              {data.staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="voice-channel" className="block text-xs font-medium text-[#2B1622] dark:text-rose-100 mb-1">
              Muloqot kanali
            </label>
            <select
              id="voice-channel"
              value={channel}
              onChange={(e) =>
                setChannel(
                  e.target.value as
                    | 'mic_recording'
                    | 'audio_upload'
                    | 'phone_call'
                    | 'telegram_text'
                    | 'instagram_text',
                )
              }
              className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
            >
              <option value="mic_recording">Mikrofon / Jonli muloqot</option>
              <option value="phone_call">Telefon qo‘ng‘irog‘i</option>
              <option value="telegram_text">Telegram yozishmasi</option>
              <option value="instagram_text">Instagram Direct</option>
              <option value="audio_upload">Audio fayl</option>
            </select>
          </div>
          <div>
            <label htmlFor="voice-module" className="block text-xs font-medium text-[#2B1622] dark:text-rose-100 mb-1">
              Biznes yo‘nalishi
            </label>
            <select
              id="voice-module"
              value={businessModule}
              onChange={(e) => setBusinessModule(e.target.value as BusinessModule)}
              className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-sm text-[#2B1622] dark:text-rose-50"
            >
              <option value="comms">Aloqa markazi / Qo‘ng‘iroq</option>
              <option value="clinic">Go‘zallik klinikasi</option>
              <option value="travel">Avia Kassa</option>
              <option value="store">Kosmetika do‘koni</option>
              <option value="all">Umumiy</option>
            </select>
          </div>
        </div>

        <div className="rounded-xl border border-pink-200/80 dark:border-pink-900/50 bg-[#FFF5F8] dark:bg-[#12090E] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#2B1622] dark:text-rose-100">
              1. Audio yozish yoki fayl yuklash
            </span>
            <span className="text-xs font-mono tabular-nums text-[#7D5A68] dark:text-pink-200/75">
              Davomiyligi: {formatDuration(seconds)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!recording ? (
              <button
                type="button"
                onClick={startMicRecording}
                className="inline-flex items-center gap-2 rounded-lg bg-[#C94A7C] hover:bg-[#B03968] text-white px-3.5 py-2 text-xs font-medium"
              >
                <Mic className="w-3.5 h-3.5" />
                Mikrofondan yozish
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  stopMicRecordingAsync();
                }}
                className="inline-flex items-center gap-2 rounded-lg bg-red-600 hover:bg-red-700 text-white px-3.5 py-2 text-xs font-medium"
              >
                <Square className="w-3.5 h-3.5" />
                To‘xtatish ({formatDuration(seconds)})
              </button>
            )}

            <label className="inline-flex items-center gap-2 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3.5 py-2 text-xs font-medium text-[#2B1622] dark:text-rose-100 cursor-pointer hover:bg-[#FCE7F3] dark:hover:bg-pink-950/40">
              <Upload className="w-3.5 h-3.5" />
              Audio fayl yuklash
              <input
                type="file"
                accept="audio/*"
                onChange={handleAudioFileUpload}
                className="hidden"
              />
            </label>

            {audioPreviewUrl && (
              <>
                <button
                  type="button"
                  disabled={transcribing}
                  onClick={handleAiTranscribe}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-3 py-2 text-xs font-medium text-[#9D174D] dark:text-pink-300 hover:bg-[#FCE7F3] disabled:opacity-60"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {transcribing ? 'Matnga o‘girilmoqda...' : 'Audio → Matn (AI)'}
                </button>
                <button
                  type="button"
                  onClick={handleClearAudio}
                  className="inline-flex items-center gap-1 rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-2.5 py-2 text-xs text-[#7D5A68] hover:text-red-600"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Tozalash
                </button>
              </>
            )}
          </div>

          {recording && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-[#9D174D] dark:text-pink-300">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span className="w-2 h-2 rounded-full bg-red-600 animate-pulse" />
                  Mikrofon signalini yozib olmoqda...
                </span>
                <span className="font-mono tabular-nums">{audioLevel}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-pink-200/70 dark:bg-pink-950/60 overflow-hidden">
                <div
                  className="h-full bg-[#C94A7C] transition-all duration-75"
                  style={{ width: `${Math.max(8, audioLevel)}%` }}
                />
              </div>
            </div>
          )}

          {audioError && (
            <p className="text-xs text-amber-700 dark:text-amber-300">{audioError}</p>
          )}

          {audioPreviewUrl && (
            <audio controls src={audioPreviewUrl} className="w-full h-9" />
          )}
        </div>

        {/* Live Speech-to-Text Dictation Bar */}
        <div className="rounded-xl border border-pink-200/80 dark:border-pink-900/50 bg-[#FFF5F8]/70 dark:bg-[#12090E]/70 p-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-[#2B1622] dark:text-rose-100">
              2. Ovoz bilan matn yozish (Diktovka):
            </span>
            <select
              aria-label="Diktovka maydoni"
              value={dictationTarget}
              onChange={(e) => setDictationTarget(e.target.value as 'client' | 'staff')}
              className="rounded-md border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-2 py-1 text-xs text-[#2B1622] dark:text-rose-50"
            >
              <option value="client">Mijoz matniga yozish</option>
              <option value="staff">Ishchi matniga yozish</option>
            </select>
            <select
              aria-label="Diktovka tili"
              value={dictationLang}
              onChange={(e) => setDictationLang(e.target.value as 'uz-UZ' | 'ru-RU')}
              className="rounded-md border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] px-2 py-1 text-xs font-mono text-[#2B1622] dark:text-rose-50"
            >
              <option value="uz-UZ">UZ</option>
              <option value="ru-RU">RU</option>
            </select>
          </div>
          <button
            type="button"
            onClick={toggleLiveDictation}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              dictating
                ? 'bg-red-600 text-white'
                : 'border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#22131B] text-[#9D174D] dark:text-pink-300 hover:bg-[#FCE7F3]'
            }`}
          >
            <Mic className="w-3.5 h-3.5" />
            {dictating ? 'Diktovkani to‘xtatish' : 'Gapirib matn yozish'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="voice-client-text" className="block text-xs font-medium text-[#2B1622] dark:text-rose-100 mb-1">
              Mijozning gapi / murojaati (yozma qayd)
            </label>
            <textarea
              id="voice-client-text"
              rows={3}
              value={clientText}
              onChange={(e) => setClientText(e.target.value)}
              placeholder="Mijoz nima dedi yoki so‘radi... (qo‘lda yozing yoki diktovka qiling)"
              className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-xs text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]"
            />
          </div>
          <div>
            <label htmlFor="voice-staff-text" className="block text-xs font-medium text-[#2B1622] dark:text-rose-100 mb-1">
              Ishchining javobi / izohi (yozma qayd)
            </label>
            <textarea
              id="voice-staff-text"
              rows={3}
              value={staffText}
              onChange={(e) => setStaffText(e.target.value)}
              placeholder="Xodim qanday javob berdi..."
              className="w-full rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-3 py-2 text-xs text-[#2B1622] dark:text-rose-50 focus:outline-none focus:ring-2 focus:ring-[#C94A7C]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2 text-xs">
            <label htmlFor="voice-outcome" className="font-medium text-[#2B1622] dark:text-rose-100">
              Natija:
            </label>
            <select
              id="voice-outcome"
              value={callOutcome}
              onChange={(e) => setCallOutcome(e.target.value)}
              className="rounded-lg border border-pink-200 dark:border-pink-900/60 bg-white dark:bg-[#12090E] px-2.5 py-1.5 text-xs text-[#2B1622] dark:text-rose-50"
            >
              <option value="Muvaffaqiyatli yakunlandi">Muvaffaqiyatli yakunlandi</option>
              <option value="Qayta aloqa kerak">Qayta aloqa kerak</option>
              <option value="Rad etildi / E’tiroz">Rad etildi / E’tiroz</option>
              <option value="Javob berilmadi">Javob berilmadi</option>
            </select>
          </div>

          <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm rounded-lg border border-pink-200 dark:border-pink-900/60 text-[#2B1622] dark:text-rose-100"
          >
            Bekor qilish
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-[#C94A7C] hover:bg-[#B03968] text-white disabled:opacity-60"
          >
            {submitting ? 'Saqlanmoqda...' : 'Yozuvni saqlash'}
          </button>
          </div>
        </div>
      </form>
    </div>
  );
};
