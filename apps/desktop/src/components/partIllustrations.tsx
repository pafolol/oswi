// Illustrations are drawn in a 160×110 viewBox, keyed by catalog id.
import type { JSX } from "react";
import { boards } from "./illustrations/boards";
import { mechanics } from "./illustrations/mechanics";
import { sensors } from "./illustrations/sensors";

export const illustrations: Record<string, JSX.Element> = {
  ...boards,
  ...sensors,
  ...mechanics,
  "battery-4aa": (
    <>
      <rect x="18" y="16" width="124" height="82" rx="8" fill="#1d1f25" />
      <rect x="18" y="12" width="124" height="82" rx="8" fill="#2c2f37" />
      <rect x="27" y="20" width="22" height="66" rx="5" fill="#ddd8c8" />
      <rect x="27" y="36" width="22" height="34" fill="#3e8e63" />
      <rect x="34" y="16" width="8" height="5" rx="1.5" fill="#b9bcc4" />
      <rect x="55" y="20" width="22" height="66" rx="5" fill="#ddd8c8" />
      <rect x="55" y="36" width="22" height="34" fill="#3e8e63" />
      <rect x="62" y="85" width="8" height="5" rx="1.5" fill="#b9bcc4" />
      <rect x="83" y="20" width="22" height="66" rx="5" fill="#ddd8c8" />
      <rect x="83" y="36" width="22" height="34" fill="#3e8e63" />
      <rect x="90" y="16" width="8" height="5" rx="1.5" fill="#b9bcc4" />
      <rect x="111" y="20" width="22" height="66" rx="5" fill="#ddd8c8" />
      <rect x="111" y="36" width="22" height="34" fill="#3e8e63" />
      <rect x="118" y="85" width="8" height="5" rx="1.5" fill="#b9bcc4" />
      <path d="M140 34 h16" stroke="#e5484d" strokeWidth={4} strokeLinecap="round" />
      <path d="M140 46 h16" stroke="#2a2c33" strokeWidth={4} strokeLinecap="round" />
    </>
  ),
  "toggle-switch": (
    <>
      <rect x="38" y="14" width="84" height="86" rx="14" fill="#1f2127" />
      <rect x="38" y="10" width="84" height="86" rx="14" fill="#33363f" />
      <rect x="50" y="20" width="60" height="66" rx="8" fill="#b92d36" />
      <rect x="50" y="20" width="60" height="34" rx="8" fill="#e5484d" />
      <rect x="50" y="46" width="60" height="8" fill="#e5484d" />
      <line x1="80" y1="28" x2="80" y2="44" stroke="#ffffff" strokeWidth={3.5} strokeLinecap="round" />
      <circle cx="80" cy="70" r="7" fill="none" stroke="#ffd6d8" strokeWidth={3} />
    </>
  ),
  "boost-converter": (
    <>
      <rect x="14" y="24" width="132" height="66" rx="5" fill="#1a4f97" />
      <rect x="14" y="20" width="132" height="66" rx="5" fill="#2468c4" />
      <circle cx="26" cy="32" r="6.5" fill="#e9c46a" />
      <circle cx="26" cy="32" r="2.6" fill="#1a1c22" />
      <circle cx="26" cy="74" r="6.5" fill="#e9c46a" />
      <circle cx="26" cy="74" r="2.6" fill="#1a1c22" />
      <circle cx="134" cy="32" r="6.5" fill="#e9c46a" />
      <circle cx="134" cy="32" r="2.6" fill="#1a1c22" />
      <circle cx="134" cy="74" r="6.5" fill="#e9c46a" />
      <circle cx="134" cy="74" r="2.6" fill="#1a1c22" />
      <rect x="40" y="28" width="36" height="22" rx="2.5" fill="#4a93f0" />
      <circle cx="69" cy="39" r="5.5" fill="#e3b860" />
      <line x1="66" y1="39" x2="72" y2="39" stroke="#8a6a2a" strokeWidth={1.6} />
      <rect x="86" y="28" width="32" height="32" rx="4" fill="#2a2c33" />
      <text x="102" y="47.5" fontSize={8} fontFamily="ui-monospace, Menlo, monospace" fill="#9aa0ad" textAnchor="middle">220</text>
      <rect x="48" y="62" width="14" height="10" rx="1.5" fill="#15161b" />
      <rect x="70" y="64" width="16" height="9" rx="1" fill="#15161b" />
      <rect x="94" y="66" width="10" height="7" rx="1" fill="#c9a36b" />
      <text x="38" y="56" fontSize={7} fontWeight={700} fontFamily="-apple-system, sans-serif" fill="#cfe0f7">IN</text>
      <text x="122" y="56" fontSize={7} fontWeight={700} fontFamily="-apple-system, sans-serif" fill="#cfe0f7" textAnchor="end">OUT</text>
    </>
  ),
  "buck-5v": (
    <>
      <rect x="20" y="24" width="120" height="66" rx="5" fill="#165a39" />
      <rect x="20" y="20" width="120" height="66" rx="5" fill="#23874f" />
      <rect x="32" y="28" width="38" height="38" rx="6" fill="#2a2c33" />
      <circle cx="51" cy="47" r="11" fill="#3a3d46" />
      <text x="51" y="50" fontSize={8} fontFamily="ui-monospace, Menlo, monospace" fill="#a5abb8" textAnchor="middle">4R7</text>
      <circle cx="94" cy="42" r="13" fill="#c9ccd4" />
      <path d="M85 42 h18 M94 33 v18" stroke="#9aa0ab" strokeWidth={1.6} />
      <rect x="110" y="56" width="20" height="13" rx="1.5" fill="#15161b" />
      <circle cx="124" cy="31" r="3" fill="#ff6b6b" />
      <circle cx="32" cy="77" r="4.5" fill="#e9c46a" />
      <circle cx="32" cy="77" r="1.8" fill="#1a1c22" />
      <circle cx="46" cy="77" r="4.5" fill="#e9c46a" />
      <circle cx="46" cy="77" r="1.8" fill="#1a1c22" />
      <circle cx="114" cy="77" r="4.5" fill="#e9c46a" />
      <circle cx="114" cy="77" r="1.8" fill="#1a1c22" />
      <circle cx="128" cy="77" r="4.5" fill="#e9c46a" />
      <circle cx="128" cy="77" r="1.8" fill="#1a1c22" />
      <text x="80" y="80" fontSize={8} fontWeight={700} fontFamily="-apple-system, sans-serif" fill="#c8ecd6" textAnchor="middle">5V</text>
    </>
  ),
  "arduino-uno-r3": (
    <>
      <rect x="10" y="12" width="140" height="92" rx="6" fill="#0f5c69" />
      <rect x="10" y="8" width="140" height="92" rx="6" fill="#17869a" />
      <rect x="3" y="20" width="28" height="24" rx="2" fill="#c7ccd4" />
      <rect x="7" y="24" width="20" height="16" rx="1" fill="#a3a9b3" />
      <rect x="3" y="64" width="25" height="22" rx="3" fill="#1b1c21" />
      <circle cx="15" cy="75" r="5" fill="#33363f" />
      <rect x="58" y="12" width="86" height="9" rx="1.5" fill="#1b1c21" />
      <line x1="61" y1="16.5" x2="142" y2="16.5" stroke="#6a707c" strokeWidth={3} strokeDasharray="3 3.6" />
      <rect x="70" y="87" width="74" height="9" rx="1.5" fill="#1b1c21" />
      <line x1="73" y1="91.5" x2="142" y2="91.5" stroke="#6a707c" strokeWidth={3} strokeDasharray="3 3.6" />
      <line x1="69" y1="53" x2="126" y2="53" stroke="#c7ccd4" strokeWidth={3} strokeDasharray="2.5 3.5" />
      <line x1="69" y1="77" x2="126" y2="77" stroke="#c7ccd4" strokeWidth={3} strokeDasharray="2.5 3.5" />
      <rect x="66" y="55" width="62" height="20" rx="2" fill="#1b1c21" />
      <circle cx="71" cy="65" r="2" fill="#33363f" />
      <rect x="40" y="34" width="16" height="8" rx="4" fill="#c7ccd4" />
      <rect x="36" y="13" width="13" height="13" rx="2" fill="#d7d9de" />
      <circle cx="42.5" cy="19.5" r="3.6" fill="#c23b3b" />
      <rect x="44" y="50" width="6" height="4" rx="1" fill="#ffd166" />
      <rect x="44" y="58" width="6" height="4" rx="1" fill="#7ae582" />
      <rect x="134" y="56" width="10" height="17" rx="1.5" fill="#1b1c21" />
    </>
  ),
  "hc-sr04": (
    <>
      <rect x="66" y="80" width="4" height="22" rx="1" fill="#d8b25a" />
      <rect x="75" y="80" width="4" height="22" rx="1" fill="#d8b25a" />
      <rect x="84" y="80" width="4" height="22" rx="1" fill="#d8b25a" />
      <rect x="93" y="80" width="4" height="22" rx="1" fill="#d8b25a" />
      <rect x="12" y="30" width="136" height="56" rx="4" fill="#173f7c" />
      <rect x="12" y="26" width="136" height="56" rx="4" fill="#2563bd" />
      <circle cx="45" cy="54" r="25" fill="#c9cdd4" />
      <circle cx="45" cy="54" r="20" fill="#9aa0ab" />
      <circle cx="45" cy="54" r="17" fill="#3b3f48" />
      <circle cx="45" cy="54" r="12" fill="none" stroke="#6b717d" strokeWidth={2} strokeDasharray="1.6 2.2" />
      <circle cx="45" cy="54" r="6" fill="none" stroke="#6b717d" strokeWidth={2} strokeDasharray="1.6 2.2" />
      <circle cx="115" cy="54" r="25" fill="#c9cdd4" />
      <circle cx="115" cy="54" r="20" fill="#9aa0ab" />
      <circle cx="115" cy="54" r="17" fill="#3b3f48" />
      <circle cx="115" cy="54" r="12" fill="none" stroke="#6b717d" strokeWidth={2} strokeDasharray="1.6 2.2" />
      <circle cx="115" cy="54" r="6" fill="none" stroke="#6b717d" strokeWidth={2} strokeDasharray="1.6 2.2" />
      <rect x="72" y="31" width="16" height="9" rx="4.5" fill="#d7dade" />
      <text x="80" y="76" fontSize={7} fontWeight={700} fontFamily="-apple-system, sans-serif" fill="#cfe0f7" textAnchor="middle">T   R</text>
    </>
  ),
  "sg90-servo": (
    <>
      <path d="M42 76 v14 q0 8 -10 10" fill="none" stroke="#8a5a3c" strokeWidth={3.5} strokeLinecap="round" />
      <path d="M48 76 v16 q0 8 -10 10" fill="none" stroke="#e5484d" strokeWidth={3.5} strokeLinecap="round" />
      <path d="M54 76 v18 q0 8 -10 10" fill="none" stroke="#f29b38" strokeWidth={3.5} strokeLinecap="round" />
      <rect x="16" y="44" width="128" height="24" rx="4" fill="#244ba6" />
      <circle cx="24" cy="56" r="3.2" fill="#13204a" />
      <circle cx="136" cy="56" r="3.2" fill="#13204a" />
      <rect x="30" y="34" width="100" height="44" rx="5" fill="#2f5fd0" />
      <rect x="30" y="34" width="100" height="10" rx="5" fill="#4a78e3" />
      <circle cx="104" cy="56" r="15" fill="#4a78e3" />
      <rect x="74" y="50" width="60" height="12" rx="6" fill="#f4f5f8" />
      <circle cx="80" cy="56" r="1.4" fill="#b8bcc6" />
      <circle cx="86" cy="56" r="1.4" fill="#b8bcc6" />
      <circle cx="122" cy="56" r="1.4" fill="#b8bcc6" />
      <circle cx="128" cy="56" r="1.4" fill="#b8bcc6" />
      <circle cx="104" cy="56" r="7" fill="#ffffff" stroke="#d5d8df" strokeWidth={1.5} />
      <circle cx="104" cy="56" r="2" fill="#b8bcc6" />
    </>
  ),
  "tt-gear-motor": (
    <>
      <rect x="6" y="42" width="10" height="6" rx="1" fill="#d8b25a" />
      <rect x="6" y="62" width="10" height="6" rx="1" fill="#d8b25a" />
      <rect x="14" y="34" width="50" height="42" rx="7" fill="#c9cdd4" />
      <rect x="14" y="34" width="12" height="42" rx="5" fill="#a7adb7" />
      <rect x="32" y="40" width="24" height="30" rx="2" fill="#e8eaee" />
      <rect x="58" y="28" width="86" height="58" rx="6" fill="#d9a91e" />
      <rect x="58" y="24" width="86" height="58" rx="6" fill="#f2c230" />
      <circle cx="68" cy="34" r="3" fill="#c9952a" />
      <circle cx="134" cy="34" r="3" fill="#c9952a" />
      <circle cx="68" cy="72" r="3" fill="#c9952a" />
      <circle cx="134" cy="72" r="3" fill="#c9952a" />
      <rect x="106" y="6" width="14" height="96" rx="3.5" fill="#f4f5f8" stroke="#00000022" strokeWidth={1} />
      <rect x="110" y="6" width="6" height="96" fill="#e3e5ea" />
      <circle cx="113" cy="53" r="11" fill="#e2b52a" />
      <circle cx="113" cy="53" r="5" fill="#f4f5f8" />
    </>
  ),
  tb6612fng: (
    <>
      <rect x="20" y="20" width="120" height="74" rx="4" fill="#8f2129" />
      <rect x="20" y="16" width="120" height="74" rx="4" fill="#d23a43" />
      <line x1="31" y1="27" x2="129" y2="27" stroke="#e9c46a" strokeWidth={7} strokeLinecap="round" strokeDasharray="0.01 14" />
      <line x1="31" y1="27" x2="129" y2="27" stroke="#4a1a1e" strokeWidth={2.6} strokeLinecap="round" strokeDasharray="0.01 14" />
      <line x1="31" y1="79" x2="129" y2="79" stroke="#e9c46a" strokeWidth={7} strokeLinecap="round" strokeDasharray="0.01 14" />
      <line x1="31" y1="79" x2="129" y2="79" stroke="#4a1a1e" strokeWidth={2.6} strokeLinecap="round" strokeDasharray="0.01 14" />
      <line x1="59" y1="42" x2="59" y2="64" stroke="#c7ccd4" strokeWidth={5} strokeDasharray="2 2.6" />
      <line x1="101" y1="42" x2="101" y2="64" stroke="#c7ccd4" strokeWidth={5} strokeDasharray="2 2.6" />
      <rect x="61" y="38" width="38" height="30" rx="2" fill="#17181d" />
      <circle cx="66" cy="43" r="1.8" fill="#33363f" />
      <rect x="34" y="44" width="11" height="6" rx="1" fill="#c9a36b" />
      <rect x="34" y="56" width="11" height="6" rx="1" fill="#c9a36b" />
      <rect x="115" y="44" width="11" height="6" rx="1" fill="#c9a36b" />
      <rect x="115" y="56" width="11" height="6" rx="1" fill="#c9a36b" />
    </>
  ),
  capacitor: (
    <>
      <rect x="70" y="78" width="3.5" height="28" rx="1" fill="#b9bdc6" />
      <rect x="87" y="78" width="3.5" height="20" rx="1" fill="#b9bdc6" />
      <rect x="56" y="10" width="48" height="74" rx="9" fill="#23366f" />
      <rect x="88" y="14" width="13" height="66" rx="5" fill="#aeb6d8" />
      <text x="94.5" y="32" fontSize={11} fontWeight={700} fontFamily="-apple-system, sans-serif" fill="#23366f" textAnchor="middle">−</text>
      <text x="94.5" y="51" fontSize={11} fontWeight={700} fontFamily="-apple-system, sans-serif" fill="#23366f" textAnchor="middle">−</text>
      <text x="94.5" y="70" fontSize={11} fontWeight={700} fontFamily="-apple-system, sans-serif" fill="#23366f" textAnchor="middle">−</text>
      <rect x="56" y="10" width="48" height="9" rx="4.5" fill="#d3d7df" />
      <text x="72" y="48" fontSize={8.5} fontWeight={700} fontFamily="-apple-system, sans-serif" fill="#e6eaf7" textAnchor="middle" transform="rotate(-90 72 48)">47µF 16V</text>
    </>
  ),
};
