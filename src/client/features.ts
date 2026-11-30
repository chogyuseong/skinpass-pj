/**
 * 빌드할 때 정하는 기능 스위치.
 */

/**
 * 사진 판독은 기본으로 꺼져 있다. Gemini API 약관이 18세 미만이 이용할 가능성이 큰 서비스를 제한하기 때문이다.
 * 켜려면 빌드할 때 VITE_PHOTO_SCAN=on, Worker에 PHOTO_SCAN=on을 모두 설정한다.
 */
export const features = { photoScan: import.meta.env.VITE_PHOTO_SCAN === 'on' };
