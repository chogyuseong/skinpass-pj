/**
 * 카메라와 바코드 인식을 켜고 끄는 훅.
 *
 * - paused가 true이거나 앱이 가려지면 카메라를 완전히 끈다.
 * - 권한 창이 떠 있는 동안 화면을 떠날 수 있으므로, 기다린 뒤에는 매번 cancelled를 확인한다.
 * - 피부 사진(components/skinPhoto/SkinPhotoCapture.tsx)도 쓴다: onBarcode가 null이면 바코드 라이브러리(zxing)를 불러오지 않고,
 *   facing으로 앞 카메라('user')를 고른다. 바코드 쪽의 동작은 그대로다(기본값 'environment').
 */

import { useEffect, useRef, useState } from 'react';
import { createBarcodeGate } from './barcodeGate.ts';

export type CameraState = 'starting' | 'live' | 'denied' | 'unavailable';

/** 카메라와 바코드 인식을 켜고, 화면을 떠나거나 앱이 가려지면 스트림을 완전히 끈다. */
export function useCamera(paused: boolean, onBarcode: ((code: string) => void) | null, facing: 'environment' | 'user' = 'environment') {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<CameraState>('starting');
  const [visible, setVisible] = useState(!document.hidden);
  // 다시 켜기를 누르면 늘어나 아래 효과를 다시 실행한다.
  const [attempt, setAttempt] = useState(0);
  // 콜백이 바뀔 때마다 카메라를 껐다 켜지 않도록 ref에 담아 둔다.
  const handler = useRef(onBarcode);
  // 바코드를 읽을지는 처음 값으로 정한다. 콜백만 바뀌었을 때 카메라를 다시 켜지 않기 위해서다.
  const reads = onBarcode !== null;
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
    // 이 효과가 켠 것만 끈다. 늦게 온 이전 스트림이 새 스트림을 끊지 않게 srcObject를 비교한다.
    const stop = () => {
      stopReader?.();
      stream?.getTracks().forEach((t) => t.stop());
      if (video && video.srcObject === stream) video.srcObject = null;
    };
    async function start() {
      // 피부 사진: 다시 찍거나 앱에 돌아왔을 때 카메라가 켜지기 전에 빈 장면을 찍지 않게 한다. 바코드 쪽은 전과 같다.
      if (!reads) setState('starting');
      if (!navigator.mediaDevices?.getUserMedia || !video) return setState('unavailable');
      try {
        // 여기서 권한 창이 뜬다. 응답하기 전에 화면을 떠날 수 있다.
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
      } catch (error) {
        if (!cancelled) setState(error instanceof DOMException && error.name === 'NotAllowedError' ? 'denied' : 'unavailable');
        return;
      }
      if (cancelled) return stop();
      video.srcObject = stream;
      await video.play().catch(() => undefined);
      if (cancelled) return stop();
      setState('live');
      if (!reads) return;
      gate.current.resume(performance.now());
      try {
        // 바코드 라이브러리는 크기가 커서 카메라가 켜진 뒤에 불러온다.
        const [{ BrowserMultiFormatOneDReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([import('@zxing/browser'), import('@zxing/library')]);
        if (cancelled) return;
        const hints = new Map([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A]]]);
        const controls = await new BrowserMultiFormatOneDReader(hints, { delayBetweenScanAttempts: 120 }).decodeFromVideoElement(video, (found) => {
          if (!found || cancelled) return;
          const code = found.getText();
          if (gate.current.accept(code, performance.now())) handler.current?.(code);
        });
        stopReader = () => controls.stop();
        if (cancelled) stop();
      } catch {
        // 바코드 인식을 불러오지 못해도 촬영은 계속 쓸 수 있다.
      }
    }
    void start();
    return () => { cancelled = true; stop(); };
  }, [active, attempt, facing, reads]);

  return { videoRef, state, retry: () => { setState('starting'); setAttempt((n) => n + 1); } };
}
