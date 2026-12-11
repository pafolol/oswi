// Sensor, display and light illustrations, drawn in a 160×110 viewBox like partIllustrations.tsx.
import type { JSX } from "react";

const MONO = "ui-monospace, Menlo, monospace";
const SANS = "-apple-system, sans-serif";

// Gold through-hole pads (ring + dark hole) at the given centers.
const pads = (points: [number, number][], r = 4, hole = 1.7) =>
  points.flatMap(([x, y]) => [
    <circle key={`${x}-${y}-g`} cx={x} cy={y} r={r} fill="#e9c46a" />,
    <circle key={`${x}-${y}-h`} cx={x} cy={y} r={hole} fill="#1a1c22" />,
  ]);
const row = (xs: number[], y: number, r?: number, hole?: number) => pads(xs.map((x) => [x, y]), r, hole);
const col = (x: number, ys: number[], r?: number, hole?: number) => pads(ys.map((y) => [x, y]), r, hole);

const RAINBOW = ["#ff4d4d", "#ff8a3d", "#ffc83d", "#c5e64a", "#4cd964", "#35d6a8", "#33c5e8", "#3b8dff", "#6b5bff", "#a557ff", "#e04cff", "#ff4da6"];

export const sensors: Record<string, JSX.Element> = {
  "ssd1306-oled": (
    <>
      <rect x="35" y="12" width="90" height="90" rx="5" fill="#1a4f97" />
      <rect x="35" y="8" width="90" height="90" rx="5" fill="#2468c4" />
      {pads([[43, 15], [117, 15]], 3.6, 1.6)}
      <rect x="40" y="19" width="80" height="54" rx="3" fill="#2f323b" />
      <rect x="43" y="22" width="74" height="48" rx="1.5" fill="#07080b" />
      <rect x="48" y="27" width="46" height="4.5" rx="2.2" fill="#e8f1ff" />
      <rect x="48" y="35" width="30" height="4.5" rx="2.2" fill="#e8f1ff" />
      <rect x="82" y="35" width="14" height="4.5" rx="2.2" fill="#5ac8fa" />
      <path d="M48 62 l9 -8 l9 5 l9 -11 l9 7 l9 -4 l10 6" fill="none" stroke="#5ac8fa" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      {row([53, 71, 89, 107], 90, 3.8, 1.7)}
      <text x="53" y="82" fontSize={7} fontWeight={700} fontFamily={SANS} fill="#cfe0f7" textAnchor="middle">GND</text>
      <text x="71" y="82" fontSize={7} fontWeight={700} fontFamily={SANS} fill="#cfe0f7" textAnchor="middle">VCC</text>
      <text x="89" y="82" fontSize={7} fontWeight={700} fontFamily={SANS} fill="#cfe0f7" textAnchor="middle">SCL</text>
      <text x="107" y="82" fontSize={7} fontWeight={700} fontFamily={SANS} fill="#cfe0f7" textAnchor="middle">SDA</text>
    </>
  ),
  "lcd-1602": (
    <>
      <rect x="10" y="24" width="140" height="62" rx="4" fill="#165a39" />
      <rect x="10" y="20" width="140" height="62" rx="4" fill="#23874f" />
      {pads([[17, 27], [143, 27], [17, 75], [143, 75]], 3.4, 1.5)}
      <line x1="34" y1="26" x2="100" y2="26" stroke="#e9c46a" strokeWidth={4.4} strokeLinecap="round" strokeDasharray="0.01 4.4" />
      <line x1="34" y1="26" x2="100" y2="26" stroke="#1a1c22" strokeWidth={1.8} strokeLinecap="round" strokeDasharray="0.01 4.4" />
      <rect x="24" y="33" width="112" height="43" rx="2.5" fill="#1d1f25" />
      <rect x="28" y="37" width="104" height="35" rx="1.5" fill="#2f86e0" />
      <line x1="32.6" y1="47.5" x2="127.4" y2="47.5" stroke="#2573cc" strokeWidth={11} strokeDasharray="4.8 1.2" />
      <line x1="32.6" y1="61.5" x2="127.4" y2="61.5" stroke="#2573cc" strokeWidth={11} strokeDasharray="4.8 1.2" />
      <text x="32.6" y="51" fontSize={10} fontWeight={700} fontFamily={MONO} fill="#f2f8ff" textLength={76} lengthAdjust="spacing">HELLO WORLD!</text>
      <text x="32.6" y="65" fontSize={10} fontWeight={700} fontFamily={MONO} fill="#f2f8ff" textLength={58} lengthAdjust="spacing">T=24.5C</text>
    </>
  ),
  "tft-24": (
    <>
      <rect x="20" y="12" width="120" height="88" rx="5" fill="#8f2129" />
      <rect x="20" y="8" width="120" height="88" rx="5" fill="#d23a43" />
      {pads([[30, 87], [130, 87]], 3.6, 1.6)}
      <rect x="27" y="14" width="106" height="64" rx="2.5" fill="#15161b" />
      <rect x="30" y="17" width="100" height="58" rx="1.5" fill="#0f2a4a" />
      <rect x="30" y="17" width="100" height="11" fill="#1e6fd0" />
      <rect x="35" y="20.5" width="26" height="4" rx="2" fill="#e8f1ff" />
      <circle cx="122" cy="22.5" r="2.5" fill="#7ae582" />
      <rect x="36" y="34" width="40" height="4.5" rx="2.2" fill="#e8f1ff" />
      <rect x="36" y="42" width="26" height="4.5" rx="2.2" fill="#9fb4d8" />
      <path d="M36 67 l10 -8 l10 5 l10 -11 l10 7" fill="none" stroke="#4cd6a0" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
      <rect x="92" y="55" width="7" height="12" rx="1.5" fill="#f29b38" />
      <rect x="102" y="48" width="7" height="19" rx="1.5" fill="#f29b38" />
      <rect x="112" y="41" width="7" height="26" rx="1.5" fill="#f2c230" />
      <line x1="50" y1="87" x2="110" y2="87" stroke="#e9c46a" strokeWidth={6} strokeLinecap="round" strokeDasharray="0.01 7.5" />
      <line x1="50" y1="87" x2="110" y2="87" stroke="#4a1a1e" strokeWidth={2.4} strokeLinecap="round" strokeDasharray="0.01 7.5" />
    </>
  ),
  vl53l0x: (
    <>
      <rect x="20" y="16" width="120" height="74" rx="5" fill="#3f2a82" />
      <rect x="20" y="12" width="120" height="74" rx="5" fill="#5b3fb5" />
      <rect x="26" y="20" width="11" height="6" rx="1" fill="#c9a36b" />
      <rect x="26" y="30" width="11" height="6" rx="1" fill="#c9a36b" />
      <rect x="123" y="20" width="11" height="6" rx="1" fill="#c9a36b" />
      <rect x="120" y="36" width="14" height="9" rx="1" fill="#15161b" />
      <rect x="54" y="22" width="52" height="36" rx="3" fill="#15161b" />
      <rect x="61" y="32" width="14" height="14" rx="2" fill="#343a5a" />
      <rect x="63" y="34" width="4" height="10" rx="1" fill="#5b6288" />
      <rect x="82" y="28" width="20" height="24" rx="2.5" fill="#343a5a" />
      <rect x="85" y="31" width="6" height="18" rx="1.5" fill="#5b6288" />
      {row([45, 59, 73, 87, 101, 115], 77, 4.5, 1.9)}
    </>
  ),
  bme280: (
    <>
      <rect x="32" y="16" width="96" height="80" rx="5" fill="#582b78" />
      <rect x="32" y="12" width="96" height="80" rx="5" fill="#7b3fa6" />
      {pads([[42, 22], [118, 22]], 4, 1.8)}
      <rect x="62" y="23" width="36" height="36" rx="4" fill="#9aa0ab" />
      <rect x="62" y="20" width="36" height="36" rx="4" fill="#c7ccd4" />
      <rect x="66" y="24" width="28" height="28" rx="3" fill="#e1e4ea" />
      <circle cx="80" cy="38" r="6.5" fill="#9aa0ab" />
      <circle cx="80" cy="38" r="3.2" fill="#3b3f48" />
      <rect x="39" y="46" width="12" height="6.5" rx="1" fill="#c9a36b" />
      <rect x="39" y="56" width="12" height="6.5" rx="1" fill="#c9a36b" />
      <rect x="104" y="46" width="14" height="10" rx="1" fill="#15161b" />
      <rect x="104" y="60" width="14" height="8" rx="1" fill="#15161b" />
      {row([50, 62, 74, 86, 98, 110], 82, 3.8, 1.7)}
    </>
  ),
  dht22: (
    <>
      <rect x="63" y="70" width="4.5" height="30" rx="1" fill="#c7ccd4" />
      <rect x="77.8" y="70" width="4.5" height="30" rx="1" fill="#c7ccd4" />
      <rect x="92.5" y="70" width="4.5" height="30" rx="1" fill="#c7ccd4" />
      <rect x="60" y="14" width="40" height="67" rx="5" fill="#aeb2bc" />
      <rect x="60" y="10" width="40" height="67" rx="5" fill="#f3f4f6" />
      <line x1="66.3" y1="19" x2="93.7" y2="19" stroke="#8f95a1" strokeWidth={3.4} strokeDasharray="3.4 2.6" />
      <line x1="66.3" y1="25" x2="93.7" y2="25" stroke="#8f95a1" strokeWidth={3.4} strokeDasharray="3.4 2.6" />
      <line x1="66.3" y1="31" x2="93.7" y2="31" stroke="#8f95a1" strokeWidth={3.4} strokeDasharray="3.4 2.6" />
      <line x1="66.3" y1="37" x2="93.7" y2="37" stroke="#8f95a1" strokeWidth={3.4} strokeDasharray="3.4 2.6" />
      <line x1="66.3" y1="43" x2="93.7" y2="43" stroke="#8f95a1" strokeWidth={3.4} strokeDasharray="3.4 2.6" />
      <line x1="66.3" y1="49" x2="93.7" y2="49" stroke="#8f95a1" strokeWidth={3.4} strokeDasharray="3.4 2.6" />
      <line x1="66.3" y1="55" x2="93.7" y2="55" stroke="#8f95a1" strokeWidth={3.4} strokeDasharray="3.4 2.6" />
      <rect x="66" y="62" width="28" height="9" rx="2" fill="#dfe2e8" />
      <circle cx="72" cy="66.5" r="1.8" fill="#aeb2bc" />
    </>
  ),
  "mq2-gas": (
    <>
      <rect x="16" y="18" width="128" height="76" rx="5" fill="#1a4f97" />
      <rect x="16" y="14" width="128" height="76" rx="5" fill="#2468c4" />
      <circle cx="54" cy="56" r="30" fill="#9aa0ab" />
      <circle cx="54" cy="52" r="30" fill="#c9ccd4" />
      <circle cx="54" cy="52" r="24" fill="#8a909c" />
      <circle cx="54" cy="52" r="20" fill="none" stroke="#5d636f" strokeWidth={2.2} strokeDasharray="1.6 2.2" />
      <circle cx="54" cy="52" r="14" fill="none" stroke="#5d636f" strokeWidth={2.2} strokeDasharray="1.6 2.2" />
      <circle cx="54" cy="52" r="8" fill="none" stroke="#5d636f" strokeWidth={2.2} strokeDasharray="1.6 2.2" />
      <circle cx="54" cy="52" r="3" fill="#5d636f" />
      <rect x="98" y="24" width="26" height="22" rx="3" fill="#4a93f0" />
      <circle cx="111" cy="35" r="6.5" fill="#e3b860" />
      <line x1="107" y1="35" x2="115" y2="35" stroke="#8a6a2a" strokeWidth={1.8} />
      <rect x="98" y="56" width="20" height="14" rx="1.5" fill="#15161b" />
      <rect x="100" y="78" width="7" height="5" rx="1" fill="#ff6b6b" />
      <rect x="112" y="78" width="7" height="5" rx="1" fill="#7ae582" />
      {col(134, [28, 42, 56, 70], 4.2, 1.8)}
    </>
  ),
  "gps-neo6m": (
    <>
      <path d="M82 52 C88 52 92 55 99 55" fill="none" stroke="#2a2c33" strokeWidth={2.8} strokeLinecap="round" />
      <rect x="8" y="30" width="71" height="52" rx="4" fill="#1a4f97" />
      <rect x="8" y="26" width="71" height="52" rx="4" fill="#2468c4" />
      {col(17, [36, 47, 58, 69], 3.6, 1.6)}
      <rect x="32" y="36" width="26" height="30" rx="2.5" fill="#15161b" />
      <circle cx="37" cy="41" r="1.8" fill="#33363f" />
      <circle cx="68" cy="36" r="3" fill="#ff6b6b" />
      <rect x="63" y="46" width="11" height="6" rx="1" fill="#c9a36b" />
      <rect x="63" y="58" width="11" height="9" rx="1" fill="#15161b" />
      <rect x="74" y="47" width="8" height="10" rx="1.5" fill="#e8eaee" />
      <rect x="103" y="32" width="49" height="49" rx="3" fill="#a8905a" />
      <rect x="103" y="28" width="49" height="49" rx="3" fill="#d4b97a" />
      <rect x="109" y="34" width="37" height="37" rx="1.5" fill="#e6cf94" stroke="#b99a5a" strokeWidth={1} />
      <polygon points="146,34 146,42 138,34" fill="#d4b97a" />
      <circle cx="121" cy="55" r="3" fill="#8a6a2a" />
      <rect x="98" y="50" width="6" height="10" rx="1.5" fill="#e8eaee" />
    </>
  ),
  mpu6050: (
    <>
      <rect x="26" y="14" width="108" height="82" rx="5" fill="#1a4f97" />
      <rect x="26" y="10" width="108" height="82" rx="5" fill="#2a6bd0" />
      {pads([[36, 20], [124, 20]], 4, 1.8)}
      <rect x="74" y="28" width="26" height="26" rx="2.5" fill="#15161b" />
      <circle cx="79" cy="33" r="1.8" fill="#33363f" />
      <rect x="108" y="40" width="11" height="6.5" rx="1" fill="#c9a36b" />
      <rect x="108" y="50" width="11" height="6.5" rx="1" fill="#c9a36b" />
      <rect x="106" y="62" width="14" height="10" rx="1" fill="#15161b" />
      <line x1="44" y1="64" x2="44" y2="40" stroke="#ffffff" strokeWidth={2} strokeLinecap="round" />
      <polygon points="44,32 39.5,41 48.5,41" fill="#ffffff" />
      <line x1="44" y1="64" x2="64" y2="64" stroke="#ffffff" strokeWidth={2} strokeLinecap="round" />
      <polygon points="72,64 63,59.5 63,68.5" fill="#ffffff" />
      <circle cx="44" cy="64" r="4.2" fill="#2a6bd0" stroke="#ffffff" strokeWidth={1.8} />
      <circle cx="44" cy="64" r="1.2" fill="#ffffff" />
      <text x="52" y="40" fontSize={8} fontWeight={700} fontFamily={SANS} fill="#e3eefc">Y</text>
      <text x="76" y="68" fontSize={8} fontWeight={700} fontFamily={SANS} fill="#e3eefc">X</text>
      {row([59, 73, 87, 101], 82, 4, 1.7)}
    </>
  ),
  "light-ldr-module": (
    <>
      <rect x="10" y="26" width="140" height="62" rx="5" fill="#1a4f97" />
      <rect x="10" y="22" width="140" height="62" rx="5" fill="#2468c4" />
      <circle cx="44" cy="57" r="21" fill="#a8884e" />
      <circle cx="44" cy="53" r="21" fill="#d9b96e" />
      <circle cx="44" cy="53" r="17" fill="#ebd59a" />
      <path d="M33 41 H55 V47 H33 V53 H55 V59 H33 V65 H55" fill="none" stroke="#6b4a1e" strokeWidth={2.8} strokeLinejoin="round" />
      <rect x="92" y="30" width="24" height="22" rx="3" fill="#4a93f0" />
      <circle cx="104" cy="41" r="6.3" fill="#e3b860" />
      <line x1="100" y1="41" x2="108" y2="41" stroke="#8a6a2a" strokeWidth={1.8} />
      <rect x="76" y="58" width="22" height="13" rx="1.5" fill="#15161b" />
      <rect x="104" y="60" width="7" height="6" rx="1" fill="#ff6b6b" />
      <rect x="114" y="60" width="7" height="6" rx="1" fill="#7ae582" />
      {col(140, [35, 45, 55, 65], 3.8, 1.6)}
    </>
  ),
  "load-cell-hx711": (
    <>
      <rect x="16" y="16" width="128" height="78" rx="5" fill="#1c6b3b" />
      <rect x="16" y="12" width="128" height="78" rx="5" fill="#2f9d57" />
      {row([52.5, 63.5, 74.5, 85.5, 96.5, 107.5], 22, 4, 1.7)}
      {row([63.5, 74.5, 85.5, 96.5], 80, 4, 1.7)}
      <line x1="66" y1="34" x2="94" y2="34" stroke="#c7ccd4" strokeWidth={4.5} strokeDasharray="2 2.6" />
      <line x1="66" y1="68" x2="94" y2="68" stroke="#c7ccd4" strokeWidth={4.5} strokeDasharray="2 2.6" />
      <rect x="62" y="37" width="36" height="28" rx="2" fill="#17181d" />
      <circle cx="67" cy="42" r="1.8" fill="#33363f" />
      <rect x="26" y="34" width="12" height="7" rx="1" fill="#c9a36b" />
      <rect x="26" y="46" width="12" height="7" rx="1" fill="#c9a36b" />
      <rect x="26" y="58" width="12" height="7" rx="1" fill="#c9a36b" />
      <rect x="122" y="34" width="12" height="10" rx="1" fill="#15161b" />
      <rect x="122" y="50" width="12" height="7" rx="1" fill="#c9a36b" />
      <rect x="122" y="62" width="12" height="7" rx="1" fill="#c9a36b" />
    </>
  ),
  "soil-moisture": (
    <>
      <path d="M12 38 H110 L148 52 Q152 55 148 58 L110 72 H12 Q10 72 10 70 V40 Q10 38 12 38 Z" transform="translate(0 4)" fill="#0b0c0f" />
      <path d="M12 38 H110 L148 52 Q152 55 148 58 L110 72 H12 Q10 72 10 70 V40 Q10 38 12 38 Z" fill="#23252c" />
      <rect x="14" y="44" width="14" height="22" rx="2" fill="#e8eaee" />
      <rect x="17" y="47" width="8" height="4" rx="1" fill="#15161b" />
      <rect x="17" y="53" width="8" height="4" rx="1" fill="#15161b" />
      <rect x="17" y="59" width="8" height="4" rx="1" fill="#15161b" />
      <rect x="34" y="46" width="22" height="18" rx="2" fill="#3f424d" />
      <circle cx="39" cy="51" r="1.8" fill="#6a707c" />
      <rect x="62" y="45" width="8" height="5" rx="1" fill="#c9a36b" />
      <rect x="62" y="60" width="8" height="5" rx="1" fill="#c9a36b" />
      <line x1="78" y1="40" x2="78" y2="70" stroke="#e8eaee" strokeWidth={1.8} strokeDasharray="3 2.4" />
      <path d="M86 55 H142 M86 46 H114 M86 64 H114" fill="none" stroke="#4a4e59" strokeWidth={3} strokeLinecap="round" />
    </>
  ),
  "pir-hc-sr501": (
    <>
      <rect x="24" y="14" width="112" height="84" rx="5" fill="#1c6b3b" />
      <rect x="24" y="10" width="112" height="84" rx="5" fill="#2f9d57" />
      <rect x="30" y="17" width="17" height="17" rx="2.5" fill="#2e6fd0" />
      <circle cx="38.5" cy="25.5" r="4.6" fill="#e3b860" />
      <line x1="35.5" y1="25.5" x2="41.5" y2="25.5" stroke="#8a6a2a" strokeWidth={1.6} />
      <rect x="113" y="17" width="17" height="17" rx="2.5" fill="#2e6fd0" />
      <circle cx="121.5" cy="25.5" r="4.6" fill="#e3b860" />
      <line x1="118.5" y1="25.5" x2="124.5" y2="25.5" stroke="#8a6a2a" strokeWidth={1.6} />
      <circle cx="80" cy="52" r="29" fill="#aeb2bc" />
      <circle cx="80" cy="48" r="29" fill="#e8eaee" />
      <circle cx="80" cy="48" r="23" fill="#f6f7f9" />
      <circle cx="80" cy="48" r="17" fill="none" stroke="#d3d7df" strokeWidth={2} />
      <circle cx="80" cy="48" r="10" fill="none" stroke="#d3d7df" strokeWidth={2} />
      <circle cx="80" cy="48" r="20" fill="none" stroke="#e1e4ea" strokeWidth={5} strokeDasharray="4 4" />
      <circle cx="80" cy="48" r="3.5" fill="#d3d7df" />
      {pads([[34, 86], [126, 86]], 3.4, 1.5)}
      {row([70, 80, 90], 87, 3.6, 1.6)}
    </>
  ),
  "line-follower-tcrt5000": (
    <>
      <rect x="8" y="30" width="144" height="48" rx="4" fill="#1a4f97" />
      <rect x="8" y="26" width="144" height="48" rx="4" fill="#2468c4" />
      <rect x="16" y="32" width="42" height="36" rx="3" fill="#1b1c21" />
      <circle cx="29" cy="50" r="9.5" fill="#3a8ff0" />
      <circle cx="29" cy="50" r="5" fill="#8cc4ff" />
      <circle cx="46" cy="50" r="9.5" fill="#0b0c10" stroke="#555a66" strokeWidth={2} />
      <circle cx="46" cy="50" r="3.5" fill="#2a2c33" />
      <rect x="68" y="34" width="22" height="22" rx="3" fill="#4a93f0" />
      <circle cx="79" cy="45" r="6" fill="#e3b860" />
      <line x1="75" y1="45" x2="83" y2="45" stroke="#8a6a2a" strokeWidth={1.8} />
      <rect x="98" y="34" width="22" height="11" rx="1.5" fill="#15161b" />
      <rect x="98" y="54" width="7" height="6" rx="1" fill="#ff6b6b" />
      <rect x="109" y="54" width="7" height="6" rx="1" fill="#7ae582" />
      {col(142, [36, 50, 64], 3.8, 1.6)}
    </>
  ),
  "rfid-rc522": (
    <>
      <rect x="17" y="12" width="126" height="84" rx="5" fill="#1a4f97" />
      <rect x="17" y="8" width="126" height="84" rx="5" fill="#2468c4" />
      <rect x="25" y="15" width="92" height="58" rx="6" fill="none" stroke="#e9c46a" strokeWidth={2.4} />
      <rect x="33" y="23" width="76" height="42" rx="4" fill="none" stroke="#e9c46a" strokeWidth={2.4} />
      <rect x="41" y="31" width="60" height="26" rx="3" fill="none" stroke="#e9c46a" strokeWidth={2.4} />
      <rect x="60" y="35" width="22" height="18" rx="2" fill="#15161b" />
      <circle cx="65" cy="40" r="1.6" fill="#33363f" />
      <rect x="124" y="24" width="11" height="20" rx="3" fill="#c7ccd4" />
      <rect x="124" y="52" width="11" height="6.5" rx="1" fill="#c9a36b" />
      <rect x="124" y="62" width="11" height="6.5" rx="1" fill="#c9a36b" />
      {row([38, 50, 62, 74, 86, 98, 110, 122], 84, 3.6, 1.6)}
    </>
  ),
  "microphone-max4466": (
    <>
      <rect x="23" y="16" width="114" height="80" rx="5" fill="#57297c" />
      <rect x="23" y="12" width="114" height="80" rx="5" fill="#7c3fae" />
      <circle cx="52" cy="56" r="23" fill="#9aa0ab" />
      <circle cx="52" cy="52" r="23" fill="#c9cdd4" />
      <circle cx="52" cy="52" r="18" fill="#9aa0ab" />
      <circle cx="52" cy="52" r="15" fill="#3b3f48" />
      <circle cx="52" cy="52" r="10" fill="none" stroke="#6b717d" strokeWidth={2} strokeDasharray="1.6 2.2" />
      <circle cx="52" cy="52" r="4.5" fill="none" stroke="#6b717d" strokeWidth={2} strokeDasharray="1.6 2.2" />
      <rect x="88" y="22" width="22" height="22" rx="3" fill="#4a93f0" />
      <circle cx="99" cy="33" r="6" fill="#e3b860" />
      <line x1="95" y1="33" x2="103" y2="33" stroke="#8a6a2a" strokeWidth={1.8} />
      <rect x="88" y="54" width="22" height="14" rx="1.5" fill="#15161b" />
      <rect x="90" y="76" width="10" height="6" rx="1" fill="#c9a36b" />
      {col(126, [30, 52, 74], 4, 1.7)}
    </>
  ),
  ds18b20: (
    <>
      <rect x="63" y="70" width="4.5" height="32" rx="1" fill="#c7ccd4" />
      <rect x="77.8" y="70" width="4.5" height="32" rx="1" fill="#c7ccd4" />
      <rect x="92.5" y="70" width="4.5" height="32" rx="1" fill="#c7ccd4" />
      <path d="M48 78 V46 A32 32 0 0 1 112 46 V78 Z" transform="translate(0 4)" fill="#0b0c0f" />
      <path d="M48 78 V46 A32 32 0 0 1 112 46 V78 Z" fill="#1b1c21" />
      <path d="M53 74 V47 A27 27 0 0 1 107 47 V74 Z" fill="#2a2c33" />
      <path d="M58 44 A22 22 0 0 1 80 25" fill="none" stroke="#3f424d" strokeWidth={3} strokeLinecap="round" />
      <text x="80" y="66" fontSize={9} fontWeight={700} fontFamily={MONO} fill="#9aa0ad" textAnchor="middle">DS18B20</text>
    </>
  ),
  "led-5mm": (
    <>
      <rect x="62" y="64" width="4.5" height="38" rx="1" fill="#c7ccd4" />
      <rect x="94" y="64" width="4.5" height="26" rx="1" fill="#c7ccd4" />
      <path d="M52 58 V40 A28 28 0 0 1 108 40 V58 Z" transform="translate(0 4)" fill="#7d1d24" />
      <rect x="46" y="62" width="68" height="7" rx="2" fill="#7d1d24" />
      <path d="M52 58 V40 A28 28 0 0 1 108 40 V58 Z" fill="#e5484d" />
      <rect x="46" y="58" width="68" height="7" rx="2" fill="#b92d36" />
      <path d="M71 58 V38 H89 V58" fill="none" stroke="#b92d36" strokeWidth={2.6} strokeLinejoin="round" />
      <ellipse cx="66" cy="27" rx="5" ry="9" transform="rotate(-28 66 27)" fill="#f58a8f" />
    </>
  ),
  "led-strip": (
    <>
      <rect x="6" y="44" width="148" height="30" rx="3" fill="#aeb2bc" />
      <rect x="6" y="40" width="148" height="30" rx="3" fill="#f1f2f5" />
      <rect x="9" y="43" width="16" height="7" rx="1" fill="#d8a548" />
      <rect x="9" y="52" width="16" height="7" rx="1" fill="#d8a548" />
      <rect x="9" y="61" width="16" height="7" rx="1" fill="#d8a548" />
      <rect x="135" y="43" width="16" height="7" rx="1" fill="#d8a548" />
      <rect x="135" y="52" width="16" height="7" rx="1" fill="#d8a548" />
      <rect x="135" y="61" width="16" height="7" rx="1" fill="#d8a548" />
      <line x1="30.5" y1="40" x2="30.5" y2="70" stroke="#3b3f48" strokeWidth={1.8} strokeDasharray="2.6 2.2" />
      <line x1="130.5" y1="40" x2="130.5" y2="70" stroke="#3b3f48" strokeWidth={1.8} strokeDasharray="2.6 2.2" />
      <line x1="35" y1="43" x2="126" y2="43" stroke="#d8a548" strokeWidth={1.4} />
      <line x1="35" y1="67" x2="126" y2="67" stroke="#d8a548" strokeWidth={1.4} />
      {[46, 70, 94, 118].flatMap((cx) => [
        <rect key={`${cx}-p`} x={cx - 9} y="46" width="18" height="18" rx="2" fill="#ffffff" stroke="#c3c7d0" strokeWidth={1} />,
        <circle key={`${cx}-l`} cx={cx} cy="55" r="6.5" fill="#f4d35e" />,
        <circle key={`${cx}-r`} cx={cx - 2.6} cy="53" r="1.7" fill="#ff4d4d" />,
        <circle key={`${cx}-g`} cx={cx + 2.6} cy="53" r="1.7" fill="#4cd964" />,
        <circle key={`${cx}-b`} cx={cx} cy="58" r="1.7" fill="#3b8dff" />,
      ])}
      <polygon points="57,52 57,58 62,55" fill="#3b3f48" />
      <polygon points="81,52 81,58 86,55" fill="#3b3f48" />
      <polygon points="105,52 105,58 110,55" fill="#3b3f48" />
    </>
  ),
  "neopixel-ring": (
    <>
      <circle cx="80" cy="56" r="44" fill="#15161b" />
      <circle cx="80" cy="52" r="44" fill="#2c2f37" />
      <circle cx="80" cy="52" r="24" fill="#15161b" stroke="#3a3d46" strokeWidth={1.5} />
      {RAINBOW.map((_, i) => (
        <rect key={`p${i}`} x="74" y="12" width="12" height="12" rx="2" fill="#f4f5f8" transform={`rotate(${15 + 30 * i} 80 52)`} />
      ))}
      {RAINBOW.map((c, i) => (
        <circle key={`d${i}`} cx="80" cy="18" r="3.2" fill={c} transform={`rotate(${15 + 30 * i} 80 52)`} />
      ))}
      <rect x="65.5" y="66" width="5" height="8" rx="1" fill="#e9c46a" />
      <rect x="72.5" y="66" width="5" height="8" rx="1" fill="#e9c46a" />
      <rect x="79.5" y="66" width="5" height="8" rx="1" fill="#e9c46a" />
      <rect x="86.5" y="66" width="5" height="8" rx="1" fill="#e9c46a" />
    </>
  ),
  buzzer: (
    <>
      <circle cx="80" cy="56" r="40" fill="#0b0c0f" />
      <circle cx="80" cy="52" r="40" fill="#1b1c21" />
      <circle cx="80" cy="52" r="35" fill="none" stroke="#2c2f37" strokeWidth={2} />
      <circle cx="80" cy="52" r="20" fill="#e8eaee" />
      <circle cx="80" cy="52" r="5.5" fill="#15161b" />
      <path d="M48 34 h12 M54 28 v12" stroke="#e8eaee" strokeWidth={3.4} strokeLinecap="round" />
    </>
  ),
  speaker: (
    <>
      <circle cx="80" cy="56" r="42" fill="#5d636f" />
      <circle cx="80" cy="52" r="42" fill="#8a909c" />
      <circle cx="52.8" cy="24.8" r="2.6" fill="#3b3e48" />
      <circle cx="107.2" cy="24.8" r="2.6" fill="#3b3e48" />
      <circle cx="52.8" cy="79.2" r="2.6" fill="#3b3e48" />
      <circle cx="107.2" cy="79.2" r="2.6" fill="#3b3e48" />
      <circle cx="80" cy="52" r="34" fill="#1b1c21" />
      <circle cx="80" cy="52" r="28" fill="#4a4e59" />
      <circle cx="80" cy="52" r="21" fill="none" stroke="#3b3e48" strokeWidth={2.2} />
      <circle cx="80" cy="52" r="11" fill="#2a2c33" />
      <path d="M72 48 A9 9 0 0 1 80 43" fill="none" stroke="#4a4e59" strokeWidth={2} strokeLinecap="round" />
      <rect x="64" y="88" width="8" height="11" rx="1.5" fill="#d8b25a" />
      <rect x="88" y="88" width="8" height="11" rx="1.5" fill="#d8b25a" />
    </>
  ),
};
