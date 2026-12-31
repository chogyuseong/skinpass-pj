/** 켜고 끄는 스위치의 그림. 역할과 이름은 감싸는 버튼이나 체크 상자가 맡는다. 누르는 동안 손잡이가 늘어난다(index.css의 .switch). */
export function SwitchMark({ on, className = '' }: { on: boolean; className?: string }) {
  return <span aria-hidden="true" data-on={on} className={`switch ${className}`}><span className="switch-knob" /></span>;
}
