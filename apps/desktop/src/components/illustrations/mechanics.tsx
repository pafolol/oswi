// Illustrations are drawn in a 160×110 viewBox, keyed by catalog id.
import type { JSX } from "react";

// Axial resistor (side view); `bands` are the three value bands, the tolerance band is gold.
const resistor = (bands: [string, string, string]): JSX.Element => (
  <>
    <rect x="6" y="53" width="40" height="4" rx="2" fill="#b9bdc6" />
    <rect x="114" y="53" width="40" height="4" rx="2" fill="#b9bdc6" />
    <rect x="48" y="46" width="64" height="26" rx="3" fill="#b79d6e" />
    <rect x="34" y="40" width="26" height="38" rx="12" fill="#b79d6e" />
    <rect x="100" y="40" width="26" height="38" rx="12" fill="#b79d6e" />
    <rect x="48" y="42" width="64" height="26" rx="3" fill="#e3c9a0" />
    <rect x="34" y="36" width="26" height="38" rx="12" fill="#e3c9a0" />
    <rect x="100" y="36" width="26" height="38" rx="12" fill="#e3c9a0" />
    <rect x="62" y="44" width="44" height="4" rx="2" fill="#f0dcb8" />
    <rect x="62" y="42" width="7" height="26" fill={bands[0]} />
    <rect x="73" y="42" width="7" height="26" fill={bands[1]} />
    <rect x="84" y="42" width="7" height="26" fill={bands[2]} />
    <rect x="97" y="42" width="7" height="26" fill="#d8b25a" />
  </>
);

const keypadLabels = ["1", "2", "3", "A", "4", "5", "6", "B", "7", "8", "9", "C", "*", "0", "#", "D"];

export const mechanics: Record<string, JSX.Element> = {
  "fan-30mm": (
    <>
      <path d="M108 42 C128 42 130 30 148 30" fill="none" stroke="#e5484d" strokeWidth={3.5} strokeLinecap="round" />
      <path d="M108 56 C128 56 130 70 148 70" fill="none" stroke="#1a1c22" strokeWidth={3.5} strokeLinecap="round" />
      <rect x="32" y="16" width="76" height="76" rx="9" fill="#15161b" />
      <rect x="32" y="12" width="76" height="76" rx="9" fill="#2a2c33" />
      <circle cx="70" cy="50" r="33" fill="#17181d" />
      {[0, 1, 2, 3, 4, 5, 6].map((i) => (
        <path
          key={i}
          d="M66 41 C58 30 62 20 79 19 C75 26 78 34 76 41 Z"
          fill="#6b7180"
          transform={`rotate(${(i * 360) / 7} 70 50)`}
        />
      ))}
      <circle cx="70" cy="50" r="11" fill="#3a3d46" />
      <circle cx="70" cy="50" r="5" fill="#2a2c33" />
      <circle cx="42" cy="22" r="3.8" fill="#0f1013" stroke="#4a4e5a" strokeWidth={1.2} />
      <circle cx="98" cy="22" r="3.8" fill="#0f1013" stroke="#4a4e5a" strokeWidth={1.2} />
      <circle cx="42" cy="78" r="3.8" fill="#0f1013" stroke="#4a4e5a" strokeWidth={1.2} />
      <circle cx="98" cy="78" r="3.8" fill="#0f1013" stroke="#4a4e5a" strokeWidth={1.2} />
    </>
  ),
  "n20-gear-motor": (
    <>
      <rect x="6" y="42" width="10" height="5" rx="1" fill="#d8b25a" />
      <rect x="6" y="63" width="10" height="5" rx="1" fill="#d8b25a" />
      <rect x="14" y="37" width="76" height="44" rx="10" fill="#8c929d" />
      <rect x="88" y="40" width="40" height="38" rx="4" fill="#a8863a" />
      <rect x="14" y="33" width="76" height="44" rx="10" fill="#c7ccd4" />
      <rect x="14" y="33" width="14" height="44" rx="10" fill="#a7adb7" />
      <rect x="22" y="37" width="62" height="6" rx="3" fill="#e3e6eb" />
      <line x1="28" y1="34" x2="28" y2="76" stroke="#8c929d" strokeWidth={1.6} />
      <rect x="88" y="36" width="40" height="38" rx="4" fill="#d8b25a" />
      <rect x="88" y="36" width="40" height="7" rx="3" fill="#ecca7a" />
      <circle cx="98" cy="64" r="3" fill="#b8913f" />
      <circle cx="118" cy="64" r="3" fill="#b8913f" />
      <circle cx="98" cy="49" r="3" fill="#b8913f" />
      <rect x="126" y="46" width="7" height="18" rx="2" fill="#c7ccd4" />
      <rect x="132" y="50" width="20" height="10" rx="2" fill="#e1e5ea" />
      <rect x="140" y="50" width="12" height="3.5" rx="1.5" fill="#b9bdc6" />
    </>
  ),
  "nema17-stepper": (
    <>
      <rect x="12" y="14" width="84" height="84" rx="6" fill="#15161b" />
      <rect x="12" y="10" width="84" height="84" rx="6" fill="#2a2c33" />
      <polygon points="26,16 82,16 90,24 90,80 82,88 26,88 18,80 18,24" fill="#c7ccd4" />
      <circle cx="28" cy="26" r="4.5" fill="#8c929d" />
      <circle cx="28" cy="26" r="1.8" fill="#2a2c33" />
      <circle cx="80" cy="26" r="4.5" fill="#8c929d" />
      <circle cx="80" cy="26" r="1.8" fill="#2a2c33" />
      <circle cx="28" cy="78" r="4.5" fill="#8c929d" />
      <circle cx="28" cy="78" r="1.8" fill="#2a2c33" />
      <circle cx="80" cy="78" r="4.5" fill="#8c929d" />
      <circle cx="80" cy="78" r="1.8" fill="#2a2c33" />
      <circle cx="54" cy="52" r="22" fill="#a7adb7" />
      <circle cx="54" cy="52" r="15" fill="#dfe2e8" />
      <circle cx="54" cy="52" r="7" fill="#f4f5f8" stroke="#9aa0ab" strokeWidth={1.2} />
      <line x1="57.5" y1="47.5" x2="57.5" y2="56.5" stroke="#9aa0ab" strokeWidth={1.5} />
      <path d="M96 44 C112 44 118 42 132 42" fill="none" stroke="#2a2c33" strokeWidth={3.2} strokeLinecap="round" />
      <path d="M96 50 C112 50 118 49 132 49" fill="none" stroke="#3e8e63" strokeWidth={3.2} strokeLinecap="round" />
      <path d="M96 56 C112 56 118 56 132 56" fill="none" stroke="#e5484d" strokeWidth={3.2} strokeLinecap="round" />
      <path d="M96 62 C112 62 118 63 132 63" fill="none" stroke="#2468c4" strokeWidth={3.2} strokeLinecap="round" />
      <rect x="132" y="36" width="18" height="32" rx="3" fill="#f4f5f8" stroke="#00000022" strokeWidth={1} />
      <rect x="138" y="40" width="6" height="4" rx="1" fill="#3a3d46" />
      <rect x="138" y="47" width="6" height="4" rx="1" fill="#3a3d46" />
      <rect x="138" y="54" width="6" height="4" rx="1" fill="#3a3d46" />
      <rect x="138" y="61" width="6" height="4" rx="1" fill="#3a3d46" />
    </>
  ),
  "solenoid-12v": (
    <>
      <path d="M44 74 v14 q0 8 -8 10" fill="none" stroke="#e5484d" strokeWidth={3.5} strokeLinecap="round" />
      <path d="M52 74 v16 q0 8 -8 10" fill="none" stroke="#2a2c33" strokeWidth={3.5} strokeLinecap="round" />
      <rect x="16" y="20" width="92" height="62" rx="4" fill="#8c929d" />
      <rect x="108" y="44" width="40" height="12" rx="3" fill="#a7adb7" />
      <rect x="16" y="16" width="92" height="62" rx="4" fill="#c7ccd4" />
      <rect x="30" y="22" width="64" height="50" rx="3" fill="#c9803a" />
      <line x1="33" y1="47" x2="94" y2="47" stroke="#8a5320" strokeWidth={50} strokeDasharray="1.4 4.6" />
      <circle cx="23" cy="26" r="3.2" fill="#3a3d46" />
      <circle cx="23" cy="68" r="3.2" fill="#3a3d46" />
      <circle cx="101" cy="26" r="3.2" fill="#3a3d46" />
      <circle cx="101" cy="68" r="3.2" fill="#3a3d46" />
      <rect x="108" y="41" width="40" height="12" rx="3" fill="#e1e5ea" />
      <line x1="124" y1="42" x2="124" y2="52" stroke="#a7adb7" strokeWidth={1.6} />
      <circle cx="140" cy="47" r="2.6" fill="#3a3d46" />
      <rect x="10" y="43" width="6" height="8" rx="1.5" fill="#a7adb7" />
    </>
  ),
  "stepper-28byj48": (
    <>
      <path d="M50 80 V96 Q50 102 56 102 H118" fill="none" stroke="#2468c4" strokeWidth={2.6} strokeLinecap="round" />
      <path d="M55 80 V93 Q55 99 61 99 H118" fill="none" stroke="#e58fb0" strokeWidth={2.6} strokeLinecap="round" />
      <path d="M60 80 V90 Q60 96 66 96 H118" fill="none" stroke="#f2c230" strokeWidth={2.6} strokeLinecap="round" />
      <path d="M65 80 V87 Q65 93 71 93 H118" fill="none" stroke="#f29b38" strokeWidth={2.6} strokeLinecap="round" />
      <path d="M70 80 V84 Q70 90 76 90 H118" fill="none" stroke="#e5484d" strokeWidth={2.6} strokeLinecap="round" />
      <rect x="6" y="36" width="108" height="16" rx="5" fill="#8c929d" />
      <rect x="6" y="32" width="108" height="16" rx="5" fill="#a7adb7" />
      <circle cx="14" cy="40" r="3.2" fill="#3a3d46" />
      <circle cx="106" cy="40" r="3.2" fill="#3a3d46" />
      <rect x="44" y="64" width="32" height="20" rx="4" fill="#2468c4" />
      <rect x="44" y="76" width="32" height="8" rx="4" fill="#1a4f97" />
      <circle cx="60" cy="44" r="32" fill="#8c929d" />
      <circle cx="60" cy="40" r="32" fill="#c7ccd4" />
      <circle cx="60" cy="40" r="26" fill="#dfe2e8" />
      <circle cx="60" cy="21" r="11" fill="#a7adb7" />
      <circle cx="60" cy="21" r="5" fill="#f4f5f8" stroke="#9aa0ab" strokeWidth={1.2} />
      <line x1="62.5" y1="18" x2="62.5" y2="24" stroke="#9aa0ab" strokeWidth={1.4} />
      <rect x="118" y="86" width="34" height="18" rx="3" fill="#f4f5f8" stroke="#00000022" strokeWidth={1} />
      <rect x="123" y="89" width="3.4" height="5.5" rx="0.8" fill="#3a3d46" />
      <rect x="128.5" y="89" width="3.4" height="5.5" rx="0.8" fill="#3a3d46" />
      <rect x="134" y="89" width="3.4" height="5.5" rx="0.8" fill="#3a3d46" />
      <rect x="139.5" y="89" width="3.4" height="5.5" rx="0.8" fill="#3a3d46" />
      <rect x="145" y="89" width="3.4" height="5.5" rx="0.8" fill="#3a3d46" />
    </>
  ),
  "water-pump-mini": (
    <>
      <path d="M30 56 C18 56 12 64 12 80" fill="none" stroke="#e5484d" strokeWidth={3.5} strokeLinecap="round" />
      <path d="M30 68 C22 68 20 78 20 96" fill="none" stroke="#1a1c22" strokeWidth={3.5} strokeLinecap="round" />
      <rect x="98" y="14" width="16" height="30" fill="#eceef2" />
      <rect x="95" y="8" width="22" height="8" rx="2" fill="#dfe2e8" />
      <line x1="98" y1="22" x2="114" y2="22" stroke="#b9bdc6" strokeWidth={2} />
      <line x1="98" y1="28" x2="114" y2="28" stroke="#b9bdc6" strokeWidth={2} />
      <rect x="30" y="42" width="104" height="50" rx="12" fill="#15161b" />
      <path d="M80 38 H122 Q134 38 134 50 V76 Q134 88 122 88 H80 Z" fill="#eceef2" />
      <path d="M42 38 H80 V88 H42 Q30 88 30 76 V50 Q30 38 42 38 Z" fill="#2a2c33" />
      <rect x="38" y="43" width="34" height="5" rx="2.5" fill="#4a4e5a" />
      <rect x="76" y="38" width="8" height="50" fill="#c9ccd4" />
      <rect x="134" y="54" width="9" height="22" rx="2" fill="#c9ccd4" />
      <rect x="138" y="58" width="5" height="3" fill="#8c929d" />
      <rect x="138" y="69" width="5" height="3" fill="#8c929d" />
    </>
  ),
  "mg996r-servo": (
    <>
      <path d="M40 78 v12 q0 8 -10 10" fill="none" stroke="#8a5a3c" strokeWidth={3.5} strokeLinecap="round" />
      <path d="M46 78 v14 q0 8 -10 10" fill="none" stroke="#e5484d" strokeWidth={3.5} strokeLinecap="round" />
      <path d="M52 78 v16 q0 8 -10 10" fill="none" stroke="#f29b38" strokeWidth={3.5} strokeLinecap="round" />
      <rect x="8" y="48" width="144" height="20" rx="4" fill="#15161b" />
      <rect x="26" y="32" width="108" height="52" rx="6" fill="#15161b" />
      <rect x="8" y="44" width="144" height="20" rx="4" fill="#2a2c33" />
      <circle cx="18" cy="54" r="4" fill="#c7ccd4" />
      <circle cx="18" cy="54" r="1.8" fill="#1a1c22" />
      <circle cx="142" cy="54" r="4" fill="#c7ccd4" />
      <circle cx="142" cy="54" r="1.8" fill="#1a1c22" />
      <rect x="26" y="28" width="108" height="52" rx="6" fill="#33363f" />
      <rect x="26" y="28" width="108" height="10" rx="6" fill="#4a4e5a" />
      <rect x="36" y="42" width="44" height="24" rx="3" fill="#dfe2e8" />
      <line x1="42" y1="50" x2="72" y2="50" stroke="#8a909c" strokeWidth={2} strokeLinecap="round" />
      <line x1="42" y1="58" x2="62" y2="58" stroke="#8a909c" strokeWidth={2} strokeLinecap="round" />
      <circle cx="108" cy="54" r="16" fill="#4a4e5a" />
      <rect x="76" y="48" width="64" height="12" rx="6" fill="#f4f5f8" />
      <circle cx="83" cy="54" r="1.4" fill="#b8bcc6" />
      <circle cx="89" cy="54" r="1.4" fill="#b8bcc6" />
      <circle cx="127" cy="54" r="1.4" fill="#b8bcc6" />
      <circle cx="133" cy="54" r="1.4" fill="#b8bcc6" />
      <circle cx="108" cy="54" r="8.5" fill="#c7ccd4" stroke="#a7adb7" strokeWidth={1.2} />
      <circle cx="108" cy="54" r="6" fill="none" stroke="#7d838f" strokeWidth={2} strokeDasharray="1.2 1.6" />
      <circle cx="108" cy="54" r="2.2" fill="#3a3d46" />
    </>
  ),
  "caster-ball": (
    <>
      <rect x="40" y="16" width="80" height="80" rx="14" fill="#15161b" />
      <rect x="40" y="12" width="80" height="80" rx="14" fill="#2a2c33" />
      <circle cx="50" cy="22" r="6.5" fill="#8c929d" />
      <circle cx="50" cy="22" r="4.5" fill="#0f1013" />
      <circle cx="110" cy="82" r="6.5" fill="#8c929d" />
      <circle cx="110" cy="82" r="4.5" fill="#0f1013" />
      <circle cx="80" cy="52" r="31" fill="#c7ccd4" />
      <circle cx="80" cy="52" r="27" fill="#1f2127" />
      <circle cx="80" cy="52" r="22" fill="#dfe2e8" stroke="#a7adb7" strokeWidth={3} />
      <ellipse cx="72" cy="43" rx="8" ry="5" fill="#ffffff" transform="rotate(-35 72 43)" />
    </>
  ),
  "wheel-65mm": (
    <>
      <circle cx="80" cy="56" r="46" fill="#15161b" />
      <circle cx="80" cy="52" r="46" fill="#2a2c33" />
      <circle cx="80" cy="52" r="42.5" fill="none" stroke="#4a4e5a" strokeWidth={5} strokeDasharray="6 5.126" />
      <circle cx="80" cy="52" r="36" fill="#1f2127" />
      <circle cx="80" cy="52" r="30" fill="#f2c230" stroke="#d9a91e" strokeWidth={3} />
      <circle cx="80" cy="34" r="6" fill="#b8891a" />
      <circle cx="97.1" cy="46.4" r="6" fill="#b8891a" />
      <circle cx="90.6" cy="66.6" r="6" fill="#b8891a" />
      <circle cx="69.4" cy="66.6" r="6" fill="#b8891a" />
      <circle cx="62.9" cy="46.4" r="6" fill="#b8891a" />
      <circle cx="80" cy="52" r="9" fill="#e2b52a" stroke="#c9952a" strokeWidth={1.5} />
      <circle cx="80" cy="52" r="4" fill="#2a2c33" />
    </>
  ),
  gears: (
    <>
      <g transform="translate(0 4)">
        <circle cx="50" cy="56" r="35" fill="none" stroke="#9aa0ab" strokeWidth={7} strokeDasharray="5.2 5.796" strokeDashoffset={8.098} />
        <circle cx="50" cy="56" r="33" fill="#9aa0ab" />
        <circle cx="109" cy="56" r="23.5" fill="none" stroke="#8c929d" strokeWidth={7} strokeDasharray="4.6 5.947" strokeDashoffset={2.3} />
        <circle cx="109" cy="56" r="21" fill="#8c929d" />
      </g>
      <circle cx="50" cy="56" r="35" fill="none" stroke="#eceef2" strokeWidth={7} strokeDasharray="5.2 5.796" strokeDashoffset={8.098} />
      <circle cx="50" cy="56" r="33" fill="#eceef2" />
      <circle cx="50" cy="38" r="5.5" fill="#9aa0ab" />
      <circle cx="67.1" cy="50.4" r="5.5" fill="#9aa0ab" />
      <circle cx="60.6" cy="70.6" r="5.5" fill="#9aa0ab" />
      <circle cx="39.4" cy="70.6" r="5.5" fill="#9aa0ab" />
      <circle cx="32.9" cy="50.4" r="5.5" fill="#9aa0ab" />
      <circle cx="50" cy="56" r="8" fill="#c9cdd4" />
      <circle cx="50" cy="56" r="3.5" fill="#6b717d" />
      <circle cx="109" cy="56" r="23.5" fill="none" stroke="#c9cdd4" strokeWidth={7} strokeDasharray="4.6 5.947" strokeDashoffset={2.3} />
      <circle cx="109" cy="56" r="21" fill="#c9cdd4" />
      <circle cx="109" cy="44" r="4.5" fill="#8c929d" />
      <circle cx="119.4" cy="62" r="4.5" fill="#8c929d" />
      <circle cx="98.6" cy="62" r="4.5" fill="#8c929d" />
      <circle cx="109" cy="56" r="6" fill="#aeb3be" />
      <circle cx="109" cy="56" r="2.5" fill="#6b717d" />
    </>
  ),
  "motor-bracket": (
    <>
      <rect x="48" y="14" width="64" height="58" rx="5" fill="#8c929d" />
      <rect x="38" y="68" width="84" height="26" rx="4" fill="#8c929d" />
      <rect x="48" y="10" width="64" height="58" rx="5" fill="#c7ccd4" />
      <rect x="38" y="64" width="84" height="26" rx="4" fill="#dfe2e8" />
      <line x1="48" y1="66" x2="112" y2="66" stroke="#a7adb7" strokeWidth={2} />
      <circle cx="80" cy="34" r="11" fill="#3a3d46" />
      <circle cx="58" cy="18" r="3.2" fill="#3a3d46" />
      <circle cx="102" cy="18" r="3.2" fill="#3a3d46" />
      <circle cx="58" cy="50" r="3.2" fill="#3a3d46" />
      <circle cx="102" cy="50" r="3.2" fill="#3a3d46" />
      <rect x="50" y="72" width="14" height="7" rx="3.5" fill="#3a3d46" />
      <rect x="96" y="72" width="14" height="7" rx="3.5" fill="#3a3d46" />
    </>
  ),
  "screws-standoffs": (
    <>
      <rect x="19" y="30" width="22" height="62" rx="2" fill="#a8863a" />
      <rect x="49" y="48" width="22" height="44" rx="2" fill="#a8863a" />
      <rect x="91" y="22" width="22" height="12" rx="5" fill="#8c929d" />
      <rect x="121" y="22" width="22" height="12" rx="5" fill="#8c929d" />
      <rect x="19" y="26" width="22" height="62" rx="2" fill="#d8b25a" />
      <rect x="26" y="26" width="8" height="62" fill="#ecca7a" />
      <rect x="19" y="26" width="3" height="62" fill="#b8913f" />
      <rect x="38" y="26" width="3" height="62" fill="#b8913f" />
      <rect x="19" y="26" width="22" height="3" rx="1" fill="#b8913f" />
      <rect x="49" y="44" width="22" height="44" rx="2" fill="#d8b25a" />
      <rect x="56" y="44" width="8" height="44" fill="#ecca7a" />
      <rect x="49" y="44" width="3" height="44" fill="#b8913f" />
      <rect x="68" y="44" width="3" height="44" fill="#b8913f" />
      <rect x="54" y="20" width="12" height="26" rx="1.5" fill="#e8c871" />
      <line x1="60" y1="24" x2="60" y2="44" stroke="#a8863a" strokeWidth={12} strokeDasharray="1.3 2.7" />
      <rect x="97" y="34" width="10" height="54" rx="2" fill="#a7adb7" />
      <line x1="102" y1="38" x2="102" y2="86" stroke="#7d838f" strokeWidth={10} strokeDasharray="1.3 2.7" />
      <rect x="127" y="34" width="10" height="40" rx="2" fill="#a7adb7" />
      <line x1="132" y1="38" x2="132" y2="72" stroke="#7d838f" strokeWidth={10} strokeDasharray="1.3 2.7" />
      <rect x="91" y="18" width="22" height="12" rx="5" fill="#c7ccd4" />
      <rect x="95" y="20" width="14" height="3" rx="1.5" fill="#eceef2" />
      <rect x="121" y="18" width="22" height="12" rx="5" fill="#c7ccd4" />
      <rect x="125" y="20" width="14" height="3" rx="1.5" fill="#eceef2" />
    </>
  ),
  "servo-bracket": (
    <>
      <path
        transform="translate(0 4)"
        d="M34 14 H50 Q52 14 52 16 V58 Q52 62 56 62 H104 Q108 62 108 58 V16 Q108 14 110 14 H126 Q130 14 130 18 V88 Q130 92 126 92 H34 Q30 92 30 88 V18 Q30 14 34 14 Z"
        fill="#8c929d"
      />
      <path
        d="M34 14 H50 Q52 14 52 16 V58 Q52 62 56 62 H104 Q108 62 108 58 V16 Q108 14 110 14 H126 Q130 14 130 18 V88 Q130 92 126 92 H34 Q30 92 30 88 V18 Q30 14 34 14 Z"
        fill="#c7ccd4"
      />
      <rect x="30" y="62" width="100" height="3" fill="#a7adb7" />
      <rect x="37" y="24" width="8" height="26" rx="4" fill="#3a3d46" />
      <rect x="115" y="24" width="8" height="26" rx="4" fill="#3a3d46" />
      <rect x="62" y="72" width="36" height="12" rx="6" fill="#3a3d46" />
      <circle cx="42" cy="78" r="4" fill="#3a3d46" />
      <circle cx="118" cy="78" r="4" fill="#3a3d46" />
    </>
  ),
  diode: (
    <>
      <rect x="6" y="52" width="48" height="5" rx="2.5" fill="#b9bdc6" />
      <rect x="106" y="52" width="48" height="5" rx="2.5" fill="#b9bdc6" />
      <rect x="40" y="40" width="80" height="36" rx="8" fill="#15161b" />
      <rect x="40" y="36" width="80" height="36" rx="8" fill="#2a2c33" />
      <rect x="48" y="40" width="42" height="5" rx="2.5" fill="#4a4e5a" />
      <rect x="96" y="36" width="14" height="36" fill="#c7ccd4" />
      <rect x="96" y="36" width="4" height="36" fill="#e3e6eb" />
    </>
  ),
  "resistor-220": resistor(["#d23a43", "#d23a43", "#7a4a2a"]),
  "resistor-1k": resistor(["#7a4a2a", "#1a1c22", "#d23a43"]),
  "resistor-2k": resistor(["#d23a43", "#1a1c22", "#d23a43"]),
  transistor: (
    <>
      <rect x="58" y="62" width="4" height="40" rx="1" fill="#b9bdc6" />
      <rect x="78" y="62" width="4" height="40" rx="1" fill="#b9bdc6" />
      <rect x="98" y="62" width="4" height="40" rx="1" fill="#b9bdc6" />
      <path d="M48 68 V46 Q48 16 80 16 Q112 16 112 46 V68 Z" fill="#15161b" />
      <path d="M48 64 V42 Q48 12 80 12 Q112 12 112 42 V64 Z" fill="#2a2c33" />
      <path d="M56 60 V42 Q56 20 80 20 Q104 20 104 42 V60 Z" fill="#3a3d46" />
      <path d="M62 44 Q62 28 76 26" fill="none" stroke="#5a5f6c" strokeWidth={3} strokeLinecap="round" />
    </>
  ),
  "push-button": (
    <>
      <rect x="30" y="26" width="16" height="6" rx="1" fill="#c7ccd4" />
      <rect x="30" y="68" width="16" height="6" rx="1" fill="#c7ccd4" />
      <rect x="114" y="26" width="16" height="6" rx="1" fill="#c7ccd4" />
      <rect x="114" y="68" width="16" height="6" rx="1" fill="#c7ccd4" />
      <rect x="42" y="16" width="76" height="76" rx="9" fill="#15161b" />
      <rect x="42" y="12" width="76" height="76" rx="9" fill="#2a2c33" />
      <rect x="49" y="19" width="62" height="62" rx="6" fill="#c7ccd4" />
      <circle cx="57" cy="27" r="3.4" fill="#8c929d" />
      <circle cx="103" cy="27" r="3.4" fill="#8c929d" />
      <circle cx="57" cy="73" r="3.4" fill="#8c929d" />
      <circle cx="103" cy="73" r="3.4" fill="#8c929d" />
      <circle cx="80" cy="54" r="22" fill="#15161b" />
      <circle cx="80" cy="50" r="22" fill="#2a2c33" />
      <circle cx="80" cy="47" r="13" fill="#4a4e5a" />
    </>
  ),
  joystick: (
    <>
      <rect x="50" y="12" width="60" height="86" rx="4" fill="#1a4f97" />
      <rect x="50" y="8" width="60" height="86" rx="4" fill="#2468c4" />
      <circle cx="58" cy="16" r="3.8" fill="#e9c46a" />
      <circle cx="58" cy="16" r="1.6" fill="#1a1c22" />
      <circle cx="102" cy="16" r="3.8" fill="#e9c46a" />
      <circle cx="102" cy="16" r="1.6" fill="#1a1c22" />
      <rect x="56" y="22" width="48" height="46" rx="4" fill="#c7ccd4" />
      <rect x="56" y="22" width="48" height="6" rx="3" fill="#e3e6eb" />
      <circle cx="80" cy="49" r="18" fill="#15161b" />
      <circle cx="80" cy="45" r="18" fill="#2a2c33" />
      <circle cx="80" cy="45" r="12" fill="none" stroke="#4a4e5a" strokeWidth={2} />
      <circle cx="80" cy="45" r="4.5" fill="#3e414b" />
      <rect x="56" y="78" width="48" height="11" rx="1.5" fill="#1a1c22" />
      <circle cx="62" cy="83.5" r="2.6" fill="#e9c46a" />
      <circle cx="71" cy="83.5" r="2.6" fill="#e9c46a" />
      <circle cx="80" cy="83.5" r="2.6" fill="#e9c46a" />
      <circle cx="89" cy="83.5" r="2.6" fill="#e9c46a" />
      <circle cx="98" cy="83.5" r="2.6" fill="#e9c46a" />
    </>
  ),
  "keypad-4x4": (
    <>
      <rect x="68" y="80" width="24" height="26" rx="2" fill="#e8b050" />
      <line x1="70" y1="98" x2="90" y2="98" stroke="#a8661b" strokeWidth={12} strokeDasharray="1.2 1.3" />
      <rect x="40" y="10" width="80" height="80" rx="6" fill="#15161b" />
      <rect x="40" y="6" width="80" height="80" rx="6" fill="#2a2c33" />
      {keypadLabels.map((label, i) => {
        const x = 44 + (i % 4) * 19;
        const y = 10 + Math.floor(i / 4) * 19;
        return (
          <g key={label}>
            <rect x={x} y={y} width="15" height="15" rx="3" fill={i % 4 === 3 ? "#e9c46a" : "#e4e7ee"} />
            <text
              x={x + 7.5}
              y={y + (label === "*" ? 12.5 : 10.8)}
              fontSize={8.5}
              fontWeight={700}
              fontFamily="-apple-system, sans-serif"
              fill="#2a2c33"
              textAnchor="middle"
            >
              {label}
            </text>
          </g>
        );
      })}
    </>
  ),
  potentiometer: (
    <>
      <rect x="58" y="80" width="4" height="24" rx="1" fill="#c7ccd4" />
      <rect x="78" y="80" width="4" height="24" rx="1" fill="#c7ccd4" />
      <rect x="98" y="80" width="4" height="24" rx="1" fill="#c7ccd4" />
      <rect x="70" y="6" width="20" height="36" rx="3" fill="#a7adb7" />
      <line x1="70" y1="22" x2="90" y2="22" stroke="#6b717d" strokeWidth={34} strokeDasharray="1.2 2.4" />
      <rect x="62" y="38" width="36" height="10" rx="2" fill="#c7ccd4" />
      <rect x="42" y="50" width="76" height="40" rx="6" fill="#1a4f97" />
      <rect x="42" y="46" width="76" height="40" rx="6" fill="#2468c4" />
      <rect x="42" y="46" width="76" height="9" rx="4.5" fill="#4a93f0" />
      <text x="80" y="76" fontSize={13} fontWeight={700} fontFamily="-apple-system, sans-serif" fill="#e6eefb" textAnchor="middle">10k</text>
    </>
  ),
  "rotary-encoder": (
    <>
      <rect x="43" y="12" width="74" height="84" rx="4" fill="#0f5c69" />
      <rect x="43" y="8" width="74" height="84" rx="4" fill="#17869a" />
      <rect x="55" y="17" width="50" height="46" rx="4" fill="#a3a9b3" />
      <rect x="55" y="15" width="50" height="46" rx="4" fill="#c7ccd4" />
      <circle cx="80" cy="38" r="17" fill="#a7adb7" />
      <circle cx="80" cy="38" r="13" fill="none" stroke="#6b717d" strokeWidth={5} strokeDasharray="1.6 2.1" />
      <circle cx="80" cy="38" r="9" fill="#e1e5ea" />
      <circle cx="80" cy="38" r="2.5" fill="#8c929d" />
      <rect x="51" y="70" width="58" height="12" rx="1.5" fill="#1a1c22" />
      <circle cx="59" cy="76" r="2.8" fill="#e9c46a" />
      <circle cx="69.5" cy="76" r="2.8" fill="#e9c46a" />
      <circle cx="80" cy="76" r="2.8" fill="#e9c46a" />
      <circle cx="90.5" cy="76" r="2.8" fill="#e9c46a" />
      <circle cx="101" cy="76" r="2.8" fill="#e9c46a" />
    </>
  ),
  breadboard: (
    <>
      <rect x="20" y="12" width="120" height="88" rx="5" fill="#b4b8c2" />
      <rect x="20" y="8" width="120" height="88" rx="5" fill="#f1f2f5" />
      <rect x="20" y="47" width="120" height="10" fill="#cfd3dc" />
      <line x1="30" y1="18" x2="130.5" y2="18" stroke="#6a707c" strokeWidth={3.4} strokeLinecap="round" strokeDasharray="0.01 6.25" />
      <line x1="30" y1="24.5" x2="130.5" y2="24.5" stroke="#6a707c" strokeWidth={3.4} strokeLinecap="round" strokeDasharray="0.01 6.25" />
      <line x1="30" y1="31" x2="130.5" y2="31" stroke="#6a707c" strokeWidth={3.4} strokeLinecap="round" strokeDasharray="0.01 6.25" />
      <line x1="30" y1="37.5" x2="130.5" y2="37.5" stroke="#6a707c" strokeWidth={3.4} strokeLinecap="round" strokeDasharray="0.01 6.25" />
      <line x1="30" y1="44" x2="130.5" y2="44" stroke="#6a707c" strokeWidth={3.4} strokeLinecap="round" strokeDasharray="0.01 6.25" />
      <line x1="30" y1="60" x2="130.5" y2="60" stroke="#6a707c" strokeWidth={3.4} strokeLinecap="round" strokeDasharray="0.01 6.25" />
      <line x1="30" y1="66.5" x2="130.5" y2="66.5" stroke="#6a707c" strokeWidth={3.4} strokeLinecap="round" strokeDasharray="0.01 6.25" />
      <line x1="30" y1="73" x2="130.5" y2="73" stroke="#6a707c" strokeWidth={3.4} strokeLinecap="round" strokeDasharray="0.01 6.25" />
      <line x1="30" y1="79.5" x2="130.5" y2="79.5" stroke="#6a707c" strokeWidth={3.4} strokeLinecap="round" strokeDasharray="0.01 6.25" />
      <line x1="30" y1="86" x2="130.5" y2="86" stroke="#6a707c" strokeWidth={3.4} strokeLinecap="round" strokeDasharray="0.01 6.25" />
    </>
  ),
  "jumper-wires": (
    <>
      {[
        "#e5484d",
        "#f29b38",
        "#f2c230",
        "#3e8e63",
        "#2468c4",
        "#8a5a3c",
      ].map((color, i) => {
        const y0 = 55 + (i - 2.5) * 12;
        const ym = 55 + (i - 2.5) * 6;
        const d = `M38 ${y0} C62 ${y0} 62 ${ym} 80 ${ym} C98 ${ym} 98 ${y0} 122 ${y0}`;
        return (
          <g key={color}>
            <rect x="8" y={y0 - 1.3} width="12" height="2.6" rx="1" fill="#c7ccd4" />
            <rect x="140" y={y0 - 1.3} width="12" height="2.6" rx="1" fill="#c7ccd4" />
            <path d={d} transform="translate(0 3)" fill="none" stroke="#00000026" strokeWidth={5} strokeLinecap="round" />
            <path d={d} fill="none" stroke={color} strokeWidth={5} strokeLinecap="round" />
            <rect x="18" y={y0 - 5} width="22" height="10" rx="2" fill="#2a2c33" />
            <rect x="120" y={y0 - 5} width="22" height="10" rx="2" fill="#2a2c33" />
          </g>
        );
      })}
    </>
  ),
};
