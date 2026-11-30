import { useEffect, useRef, useState } from 'react';
import { createBarcodeGate } from './barcodeGate.ts';

export type CameraState = 'starting' | 'live' | 'denied' | 'unavailable';

/** 카메라와 바코드 인식을 켜고, 화면을 떠나거나 앱이 가려지면 스트림을 완전히 끈다. */
export function useCamera(paused: boolean, onBarcode: (code: string) => void) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<CameraState>('starting');
  const [visible, setVisible] = useState(!document.hidden);
  const [attempt, setAttempt] = useState(0);
  const handler = useRef(onBarcode);
  const gate = useRef(createBarcodeGate());
  useEffect(() => { handler.current = onBarcode; });
  useEffect(() => {
    const update = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);

  const active = visible && !paused;
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let stopReader: (() => void) | null = null;
    const video = videoRef.current;
    const stop = () => {
      stopReader?.();
      stream?.getTracks().forEach((t) => t.stop());
      if (video && video.srcObject === stream) video.srcObject = null;
    };
    async function start() {
      if (!navigator.mediaDevices?.getUserMedia || !video) return setState('unavailable');
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
      } catch (error) {
        if (!cancelled) setState(error instanceof DOMException && error.name === 'NotAllowedError' ? 'denied' : 'unavailable');
        return;
      }
      if (cancelled) return stop();
      video.srcObject = stream;
      await video.play().catch(() => undefined);
      if (cancelled) return stop();
      setState('live');
      gate.current.resume(performance.now());
      try {
        const [{ BrowserMultiFormatOneDReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([import('@zxing/browser'), import('@zxing/library')]);
        if (cancelled) return;
        const hints = new Map([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A]]]);
        const controls = await new BrowserMultiFormatOneDReader(hints, { delayBetweenScanAttempts: 120 }).decodeFromVideoElement(video, (found) => {
          if (!found || cancelled) return;
          const code = found.getText();
          if (gate.current.accept(code, performance.now())) handler.current(code);
        });
        stopReader = () => controls.stop();
        if (cancelled) stop();
      } catch {
        // 바코드 인식을 불러오지 못해도 촬영은 계속 쓸 수 있다.
      }
    }
    void start();
    return () => { cancelled = true; stop(); };
  }, [active, attempt]);

  return { videoRef, state, retry: () => { setState('starting'); setAttempt((n) => n + 1); } };
}
