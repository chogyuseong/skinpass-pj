/**
 * 개인정보 안내. 실제 동작과 같아야 한다.
 * 서버로 보내는 값이나 외부 서비스를 바꾸면 이 파일과 docs/legal/privacy-draft.md를 함께 고친다.
 */

import { X } from 'lucide-react';
import { usePhotoStatus } from '../../lib/photo.ts';
import { Sheet } from '../ui/Sheet.tsx';

const SECTIONS: readonly [string, string][] = [
  ['이 기기에만 저장하는 것', '피부 타입과 차단 설정, 식단 기록, 피부 체크인, 유제품 쉬기를 시작한 날과 유제품을 먹었는지에 대한 답, 최근 확인한 상품, 등록 요청한 바코드, 등록되지 않은 바코드에서 답한 포장지의 우유 표시, 피하는 것, 음식 사진을 보내는 데 동의했는지(업체 이름과 시각), 피부 사진(하루 한 장, 52장까지), 앱을 마지막으로 연 날짜는 이 기기에만 저장합니다. 피부 사진은 저절로 지우지 않으며, 크기 때문에 기록 파일에도 넣지 않습니다. 등록 요청한 바코드는 등록되었는지 하루 한 번 상품을 찾을 때와 같은 방법으로 조회하고, 등록되거나 90일이 지나면 지웁니다. 포장지의 우유 표시 답은 최근 100개까지만, 유제품을 먹었는지에 대한 답은 최근 400일까지만 남깁니다. 나머지는 서버로 보내지 않습니다.'],
  ['서버로 보내는 것', '상품을 찾을 때 바코드 숫자, 상품 번호 또는 검색어를 보냅니다. 등록 요청을 누르면 바코드 숫자를 보내 요청 횟수와 날짜만 남깁니다. 포장지와 달라요를 누르면 바코드 숫자를 보내 신고 횟수와 날짜만 남깁니다. 화면에 오류가 나면 오류의 종류와 코드 위치, 그때 보던 탭, 앱 버전을 보내 날짜별 횟수만 남깁니다(오류 내용은 보내지 않습니다). 앱을 그날 처음 연 것, 바코드를 찾았는지, 검색·기록·체크인을 했는지, 유제품 쉬기를 시작했는지, 유제품을 먹었는지 답했는지를 종류 이름만 보내 날짜별 횟수로 남깁니다. 음식 사진 예시를 열었는지, 음식 사진을 읽었는지, 피부 사진을 저장했는지도 같은 방법으로 날짜별 횟수만 남깁니다(사진과 날짜는 들어가지 않습니다). 바코드, 검색어, 점수, 기록 내용, 유제품 답의 내용은 이때 보내지 않으며, 같은 기기인지 알아보는 값도 보내지 않습니다. 아침 체크인 알림을 켜면 알림 주소와 받을 시각을 저장하고, 알림을 끄거나 모든 기록을 지우거나 알림 주소가 없어지면 지웁니다. 이 정보에는 이름이나 기록이 들어 있지 않습니다.'],
  ['거치는 서비스', '앱과 서버, 글꼴은 Cloudflare에서 제공합니다. 연결하는 과정에서 Cloudflare가 IP 주소 같은 접속 정보를 처리할 수 있습니다. 아침 체크인 알림은 브라우저의 푸시 서비스(Google, Apple, Mozilla, Microsoft 중 사용하는 브라우저의 것)를 거쳐 전달되며, 알림에는 내용을 싣지 않습니다. IP 주소는 짧은 시간에 요청이 몰리는 것을 막는 데도 쓰며 앱의 저장소에는 남기지 않습니다.'],
  ['카메라', '바코드를 읽는 카메라 영상은 이 기기 밖으로 보내지 않습니다. 피부 사진을 찍는 앞 카메라 영상과 찍은 피부 사진은 이 기기에만 두며 AI로 읽거나 점수를 매기지 않습니다.'],
  ['기록 지우기', '프로필의 모든 기록 지우기를 누르면 이 기기의 기록과 피부 사진이 지워집니다. 피부 사진은 피부 로그에서 한 장씩 지울 수도 있습니다. 브라우저의 사이트 데이터를 지워도 함께 지워지니 필요하면 먼저 기록을 내보내고, 피부 사진은 한 장씩 저장하세요.'],
  ['상품 정보의 출처', '일부 상품 정보는 Open Food Facts(ODbL)에서 가져왔습니다. 나머지 근거는 상품마다 표시합니다.'],
];

/** 음식 사진 항목. 서버가 사진 읽기를 준비했다고 답했을 때만 보인다(lib/photo.ts). 업체 이름은 서버의 답에서 온다. */
const photoSection = (vendor: string): [string, string] => ['음식 사진', `음식 사진 찍기나 앨범에서 고르기를 누르고 동의하면, 고른 사진을 줄여 위치 정보를 지운 뒤 ${vendor}로 보내 음식을 알아봅니다. 스킨패스 서버는 사진과 읽은 결과를 저장하지 않고, 이 기기에도 사진을 남기지 않습니다. 하루에 읽는 사진 수를 제한하려고 날짜별 횟수만 남깁니다. 프로필, 피하는 것, 기록은 사진과 함께 보내지 않습니다.`];

export function PrivacySheet({ onClose }: { onClose: () => void }) {
  const photo = usePhotoStatus();
  const sections = photo.ready ? [...SECTIONS.slice(0, 4), photoSection(photo.vendor), ...SECTIONS.slice(4)] : SECTIONS;
  return (
    <Sheet label="개인정보 안내" onClose={onClose}>
      <div className="sticky top-0 flex items-center justify-between border-b border-hairline bg-surface py-1 pl-4 pr-1">
        <h2 className="font-semibold">개인정보 안내</h2>
        <button type="button" onClick={onClose} aria-label="개인정보 안내 닫기" className="grid size-11 place-items-center"><X size={20} strokeWidth={1.5} /></button>
      </div>
      <article className="space-y-4 p-4 pb-[calc(16px+env(safe-area-inset-bottom))]">
        {sections.map(([title, body]) => <section key={title}><h3 className="font-semibold">{title}</h3><p className="mt-1 text-sm text-ink-secondary">{body}</p></section>)}
      </article>
    </Sheet>
  );
}
