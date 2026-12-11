// Board and module illustrations, drawn in a 160×110 viewBox, keyed by catalog id.
import type { JSX } from "react";

export const boards: Record<string, JSX.Element> = {
  "esp32-devkitc": (
    <>
      <rect x="10" y="18" width="138" height="71" rx="5" fill="#15161b" />
      <rect x="10" y="14" width="138" height="71" rx="5" fill="#2a2c33" />
      <rect x="40" y="17" width="96" height="8" rx="1.5" fill="#1b1c21" />
      <line x1="43" y1="21" x2="134" y2="21" stroke="#d8b25a" strokeWidth={3} strokeDasharray="3 3.5" />
      <rect x="40" y="74" width="96" height="8" rx="1.5" fill="#1b1c21" />
      <line x1="43" y1="78" x2="134" y2="78" stroke="#d8b25a" strokeWidth={3} strokeDasharray="3 3.5" />
      <rect x="12" y="27" width="70" height="46" rx="2" fill="#1b1c21" />
      <path d="M16 36 H30 V42 H16 V48 H30 V54 H16 V60 H30 V66" fill="none" stroke="#e9c46a" strokeWidth={2} />
      <rect x="38" y="30" width="42" height="40" rx="1.5" fill="#c7ccd4" />
      <rect x="42" y="34" width="34" height="32" rx="1" fill="#aeb4be" />
      <rect x="86" y="36" width="6" height="4" rx="1" fill="#ff6b6b" />
      <rect x="100" y="42" width="16" height="16" rx="1.5" fill="#15161b" />
      <circle cx="104" cy="46" r="1.6" fill="#33363f" />
      <rect x="121" y="44" width="12" height="12" rx="1.5" fill="#15161b" />
      <rect x="112" y="29" width="10" height="10" rx="2" fill="#c7ccd4" />
      <circle cx="117" cy="34" r="2.8" fill="#33363f" />
      <rect x="112" y="61" width="10" height="10" rx="2" fill="#c7ccd4" />
      <circle cx="117" cy="66" r="2.8" fill="#33363f" />
      <rect x="138" y="42" width="14" height="22" rx="2" fill="#c7ccd4" />
      <rect x="141" y="46" width="8" height="14" rx="1" fill="#a3a9b3" />
    </>
  ),
  "arduino-mega-2560": (
    <>
      <rect x="10" y="16" width="140" height="73" rx="6" fill="#0f5c69" />
      <rect x="10" y="12" width="140" height="73" rx="6" fill="#17869a" />
      <rect x="3" y="20" width="28" height="24" rx="2" fill="#c7ccd4" />
      <rect x="7" y="24" width="20" height="16" rx="1" fill="#a3a9b3" />
      <rect x="3" y="54" width="25" height="22" rx="3" fill="#1b1c21" />
      <circle cx="15" cy="65" r="5" fill="#33363f" />
      <rect x="34" y="14" width="12" height="12" rx="2" fill="#d7d9de" />
      <circle cx="40" cy="20" r="3.4" fill="#c23b3b" />
      <rect x="50" y="14" width="88" height="9" rx="1.5" fill="#1b1c21" />
      <line x1="53" y1="18.5" x2="136" y2="18.5" stroke="#6a707c" strokeWidth={3} strokeDasharray="3 3.6" />
      <rect x="44" y="75" width="40" height="8" rx="1.5" fill="#1b1c21" />
      <line x1="47" y1="79" x2="82" y2="79" stroke="#6a707c" strokeWidth={3} strokeDasharray="3 3.6" />
      <rect x="92" y="75" width="40" height="8" rx="1.5" fill="#1b1c21" />
      <line x1="95" y1="79" x2="130" y2="79" stroke="#6a707c" strokeWidth={3} strokeDasharray="3 3.6" />
      <rect x="132" y="28" width="16" height="46" rx="1.5" fill="#1b1c21" />
      <line x1="137" y1="31" x2="137" y2="71" stroke="#6a707c" strokeWidth={3} strokeDasharray="3 3.6" />
      <line x1="143" y1="31" x2="143" y2="71" stroke="#6a707c" strokeWidth={3} strokeDasharray="3 3.6" />
      <rect x="63" y="29" width="38" height="38" fill="none" stroke="#c7ccd4" strokeWidth={2.5} strokeDasharray="1.8 2.6" />
      <rect x="66" y="32" width="32" height="32" rx="2" fill="#1b1c21" />
      <circle cx="71" cy="37" r="1.8" fill="#33363f" />
      <rect x="42" y="34" width="12" height="12" rx="1" fill="#1b1c21" />
      <rect x="40" y="52" width="16" height="7" rx="3.5" fill="#c7ccd4" />
      <rect x="40" y="64" width="6" height="4" rx="1" fill="#ffd166" />
      <rect x="49" y="64" width="6" height="4" rx="1" fill="#7ae582" />
      <rect x="108" y="40" width="12" height="18" rx="1.5" fill="#1b1c21" />
    </>
  ),
  "arduino-nano": (
    <>
      <rect x="10" y="29" width="140" height="58" rx="5" fill="#125673" />
      <rect x="10" y="25" width="140" height="58" rx="5" fill="#1d7fa6" />
      <rect x="3" y="42" width="22" height="24" rx="2" fill="#c7ccd4" />
      <rect x="7" y="47" width="14" height="14" rx="1" fill="#a3a9b3" />
      <rect x="28" y="27" width="118" height="9" rx="1.5" fill="#1b1c21" />
      <line x1="31" y1="31.5" x2="143" y2="31.5" stroke="#d8b25a" strokeWidth={3.5} strokeDasharray="3.5 4.3" />
      <rect x="28" y="72" width="118" height="9" rx="1.5" fill="#1b1c21" />
      <line x1="31" y1="76.5" x2="143" y2="76.5" stroke="#d8b25a" strokeWidth={3.5} strokeDasharray="3.5 4.3" />
      <rect x="32" y="49" width="12" height="12" rx="2" fill="#c7ccd4" />
      <circle cx="38" cy="55" r="3" fill="#33363f" />
      <rect x="50" y="46" width="22" height="14" rx="1.5" fill="#1b1c21" />
      <rect x="62" y="64" width="6" height="4" rx="1" fill="#ffd166" />
      <rect x="71" y="64" width="6" height="4" rx="1" fill="#7ae582" />
      <rect x="83.5" y="41.5" width="29" height="29" fill="none" stroke="#c7ccd4" strokeWidth={2.4} strokeDasharray="1.8 2.4" />
      <rect x="86" y="44" width="24" height="24" rx="2" fill="#1b1c21" />
      <circle cx="90" cy="48" r="1.6" fill="#33363f" />
      <rect x="122" y="47" width="14" height="14" rx="1" fill="#1b1c21" />
      <line x1="125" y1="51" x2="133" y2="51" stroke="#d8b25a" strokeWidth={2.4} strokeDasharray="2.4 2.6" />
      <line x1="125" y1="57" x2="133" y2="57" stroke="#d8b25a" strokeWidth={2.4} strokeDasharray="2.4 2.6" />
    </>
  ),
  "esp32-c3-mini": (
    <>
      <rect x="10" y="17" width="140" height="83" rx="6" fill="#16171c" />
      <rect x="10" y="13" width="140" height="83" rx="6" fill="#2c2f38" />
      <rect x="38" y="16" width="104" height="9" rx="1.5" fill="#1b1c21" />
      <line x1="41" y1="20.5" x2="139" y2="20.5" stroke="#d8b25a" strokeWidth={3} strokeDasharray="3.5 5" />
      <rect x="38" y="84" width="104" height="9" rx="1.5" fill="#1b1c21" />
      <line x1="41" y1="88.5" x2="139" y2="88.5" stroke="#d8b25a" strokeWidth={3} strokeDasharray="3.5 5" />
      <rect x="12" y="29" width="54" height="54" rx="2" fill="#1b1c21" />
      <path d="M16 36 H23 V42 H16 V48 H23 V54 H16 V60 H23 V66 H16 V72" fill="none" stroke="#e9c46a" strokeWidth={1.8} />
      <rect x="28" y="32" width="36" height="48" rx="1.5" fill="#c7ccd4" />
      <rect x="32" y="36" width="28" height="40" rx="1" fill="#aeb4be" />
      <rect x="82" y="32" width="12" height="12" rx="2" fill="#c7ccd4" />
      <circle cx="88" cy="38" r="3" fill="#33363f" />
      <rect x="82" y="64" width="12" height="12" rx="2" fill="#c7ccd4" />
      <circle cx="88" cy="70" r="3" fill="#33363f" />
      <rect x="102" y="49" width="10" height="10" rx="1.5" fill="#e8eaee" />
      <circle cx="107" cy="54" r="2.6" fill="#7ae582" />
      <rect x="118" y="38" width="16" height="20" rx="1.5" fill="#15161b" />
      <circle cx="122" cy="42" r="1.6" fill="#33363f" />
      <rect x="140" y="42" width="14" height="24" rx="2" fill="#c7ccd4" />
      <rect x="143" y="47" width="8" height="14" rx="1" fill="#a3a9b3" />
    </>
  ),
  "esp32-s3-devkitc": (
    <>
      <rect x="10" y="31" width="140" height="56" rx="5" fill="#15161b" />
      <rect x="10" y="27" width="140" height="56" rx="5" fill="#2a2c33" />
      <rect x="36" y="29" width="104" height="7" rx="1.5" fill="#1b1c21" />
      <line x1="39" y1="32.5" x2="137" y2="32.5" stroke="#d8b25a" strokeWidth={2.6} strokeDasharray="2.6 3" />
      <rect x="36" y="74" width="104" height="7" rx="1.5" fill="#1b1c21" />
      <line x1="39" y1="77.5" x2="137" y2="77.5" stroke="#d8b25a" strokeWidth={2.6} strokeDasharray="2.6 3" />
      <rect x="12" y="37" width="54" height="36" rx="2" fill="#1b1c21" />
      <path d="M16 42 H23 V48 H16 V54 H23 V60 H16 V66" fill="none" stroke="#e9c46a" strokeWidth={1.8} />
      <rect x="28" y="39" width="36" height="32" rx="1.5" fill="#c7ccd4" />
      <rect x="32" y="43" width="28" height="24" rx="1" fill="#aeb4be" />
      <rect x="72" y="50" width="9" height="9" rx="1.5" fill="#e8eaee" />
      <circle cx="76.5" cy="54.5" r="2.4" fill="#7ae582" />
      <rect x="88" y="62" width="5" height="3" rx="1" fill="#ff6b6b" />
      <rect x="100" y="40" width="9" height="9" rx="2" fill="#c7ccd4" />
      <circle cx="104.5" cy="44.5" r="2.4" fill="#33363f" />
      <rect x="100" y="62" width="9" height="9" rx="2" fill="#c7ccd4" />
      <circle cx="104.5" cy="66.5" r="2.4" fill="#33363f" />
      <rect x="114" y="46" width="12" height="16" rx="1.5" fill="#15161b" />
      <rect x="140" y="40" width="14" height="12" rx="3" fill="#c7ccd4" />
      <line x1="144" y1="46" x2="150" y2="46" stroke="#6a707c" strokeWidth={2} strokeLinecap="round" />
      <rect x="140" y="58" width="14" height="12" rx="3" fill="#c7ccd4" />
      <line x1="144" y1="64" x2="150" y2="64" stroke="#6a707c" strokeWidth={2} strokeLinecap="round" />
    </>
  ),
  "esp8266-nodemcu": (
    <>
      <rect x="10" y="16" width="140" height="76" rx="5" fill="#182a5e" />
      <rect x="10" y="12" width="140" height="76" rx="5" fill="#2a3f86" />
      <rect x="28" y="14" width="112" height="9" rx="1.5" fill="#1b1c21" />
      <line x1="31" y1="18.5" x2="137" y2="18.5" stroke="#d8b25a" strokeWidth={3} strokeDasharray="3 4.4" />
      <rect x="28" y="77" width="112" height="9" rx="1.5" fill="#1b1c21" />
      <line x1="31" y1="81.5" x2="137" y2="81.5" stroke="#d8b25a" strokeWidth={3} strokeDasharray="3 4.4" />
      <rect x="12" y="28" width="72" height="44" rx="2" fill="#1b1c21" />
      <path d="M17 34 H30 V40 H17 V46 H30 V52 H17 V58 H30 V64" fill="none" stroke="#e9c46a" strokeWidth={2} />
      <rect x="38" y="31" width="44" height="38" rx="1.5" fill="#c7ccd4" />
      <rect x="42" y="35" width="36" height="30" rx="1" fill="#aeb4be" />
      <rect x="92" y="33" width="11" height="11" rx="2" fill="#c7ccd4" />
      <circle cx="97.5" cy="38.5" r="2.8" fill="#33363f" />
      <rect x="92" y="55" width="11" height="11" rx="2" fill="#c7ccd4" />
      <circle cx="97.5" cy="60.5" r="2.8" fill="#33363f" />
      <rect x="110" y="40" width="18" height="18" rx="1.5" fill="#15161b" />
      <circle cx="114.5" cy="44.5" r="1.6" fill="#33363f" />
      <rect x="112" y="64" width="12" height="6" rx="1" fill="#15161b" />
      <rect x="140" y="38" width="14" height="24" rx="2" fill="#c7ccd4" />
      <rect x="143" y="43" width="8" height="14" rx="1" fill="#a3a9b3" />
    </>
  ),
  "raspberry-pi-5": (
    <>
      <rect x="12" y="12" width="136" height="90" rx="7" fill="#165a39" />
      <rect x="12" y="8" width="136" height="90" rx="7" fill="#23874f" />
      <circle cx="20" cy="16" r="5.2" fill="#e9c46a" />
      <circle cx="20" cy="16" r="2.2" fill="#1a1c22" />
      <circle cx="20" cy="88" r="5.2" fill="#e9c46a" />
      <circle cx="20" cy="88" r="2.2" fill="#1a1c22" />
      <circle cx="113" cy="88" r="5.2" fill="#e9c46a" />
      <circle cx="113" cy="88" r="2.2" fill="#1a1c22" />
      <rect x="28" y="10" width="84" height="12" rx="1.5" fill="#1b1c21" />
      <line x1="31" y1="14" x2="109" y2="14" stroke="#d8b25a" strokeWidth={3} strokeDasharray="3 3.6" />
      <line x1="31" y1="18.5" x2="109" y2="18.5" stroke="#d8b25a" strokeWidth={3} strokeDasharray="3 3.6" />
      <rect x="40" y="34" width="42" height="38" rx="3" fill="#c7ccd4" />
      <rect x="45" y="39" width="32" height="28" rx="2" fill="#aeb4be" />
      <rect x="90" y="38" width="14" height="22" rx="1.5" fill="#15161b" />
      <rect x="90" y="66" width="14" height="10" rx="1.5" fill="#15161b" />
      <rect x="122" y="12" width="30" height="28" rx="2" fill="#c7ccd4" />
      <rect x="126" y="16" width="22" height="20" rx="1" fill="#a3a9b3" />
      <rect x="130" y="24" width="14" height="8" rx="1" fill="#6a707c" />
      <rect x="122" y="44" width="30" height="24" rx="2" fill="#c7ccd4" />
      <rect x="126" y="48" width="22" height="7" rx="1" fill="#2563bd" />
      <rect x="126" y="58" width="22" height="7" rx="1" fill="#2563bd" />
      <rect x="122" y="72" width="30" height="24" rx="2" fill="#c7ccd4" />
      <rect x="126" y="76" width="22" height="7" rx="1" fill="#1b1c21" />
      <rect x="126" y="86" width="22" height="7" rx="1" fill="#1b1c21" />
      <rect x="32" y="86" width="15" height="14" rx="3" fill="#c7ccd4" />
      <rect x="36" y="92" width="7" height="3" rx="1" fill="#6a707c" />
      <rect x="54" y="88" width="14" height="11" rx="2" fill="#c7ccd4" />
      <rect x="57" y="93" width="8" height="3" rx="1" fill="#6a707c" />
      <rect x="74" y="88" width="14" height="11" rx="2" fill="#c7ccd4" />
      <rect x="77" y="93" width="8" height="3" rx="1" fill="#6a707c" />
    </>
  ),
  "raspberry-pi-pico-w": (
    <>
      <rect x="10" y="28" width="140" height="58" rx="5" fill="#165a39" />
      <rect x="10" y="24" width="140" height="58" rx="5" fill="#23874f" />
      <line x1="17" y1="29" x2="145" y2="29" stroke="#e9c46a" strokeWidth={5} strokeLinecap="round" strokeDasharray="0.01 6.7" />
      <line x1="17" y1="29" x2="145" y2="29" stroke="#1a1c22" strokeWidth={1.8} strokeLinecap="round" strokeDasharray="0.01 6.7" />
      <line x1="17" y1="77" x2="145" y2="77" stroke="#e9c46a" strokeWidth={5} strokeLinecap="round" strokeDasharray="0.01 6.7" />
      <line x1="17" y1="77" x2="145" y2="77" stroke="#1a1c22" strokeWidth={1.8} strokeLinecap="round" strokeDasharray="0.01 6.7" />
      <rect x="3" y="41" width="22" height="24" rx="2" fill="#c7ccd4" />
      <rect x="7" y="46" width="14" height="14" rx="1" fill="#a3a9b3" />
      <rect x="32" y="47" width="14" height="12" rx="2" fill="#e8eaee" />
      <rect x="36" y="49.5" width="6" height="7" rx="1.5" fill="#a3a9b3" />
      <rect x="52" y="38" width="5" height="3" rx="1" fill="#7ae582" />
      <rect x="56" y="48" width="12" height="10" rx="1.5" fill="#15161b" />
      <rect x="73.5" y="38.5" width="29" height="29" fill="none" stroke="#c7ccd4" strokeWidth={2} strokeDasharray="1.6 2.4" />
      <rect x="76" y="41" width="24" height="24" rx="2" fill="#15161b" />
      <circle cx="80.5" cy="45.5" r="1.6" fill="#33363f" />
      <rect x="112" y="38" width="22" height="28" rx="1.5" fill="#c7ccd4" />
      <rect x="115" y="41" width="16" height="22" rx="1" fill="#aeb4be" />
      <path d="M138 38 H146 V44 H138 V50 H146 V56 H138 V62 H146" fill="none" stroke="#e9c46a" strokeWidth={1.8} />
    </>
  ),
  "raspberry-pi-zero-2w": (
    <>
      <rect x="10" y="26" width="140" height="65" rx="7" fill="#165a39" />
      <rect x="10" y="22" width="140" height="65" rx="7" fill="#23874f" />
      <circle cx="18" cy="30" r="4.5" fill="#e9c46a" />
      <circle cx="18" cy="30" r="1.9" fill="#1a1c22" />
      <circle cx="142" cy="30" r="4.5" fill="#e9c46a" />
      <circle cx="142" cy="30" r="1.9" fill="#1a1c22" />
      <circle cx="17" cy="79" r="4.5" fill="#e9c46a" />
      <circle cx="17" cy="79" r="1.9" fill="#1a1c22" />
      <circle cx="142" cy="79" r="4.5" fill="#e9c46a" />
      <circle cx="142" cy="79" r="1.9" fill="#1a1c22" />
      <line x1="30" y1="30" x2="130" y2="30" stroke="#e9c46a" strokeWidth={4} strokeLinecap="round" strokeDasharray="0.01 5.46" />
      <line x1="30" y1="30" x2="130" y2="30" stroke="#1a1c22" strokeWidth={1.5} strokeLinecap="round" strokeDasharray="0.01 5.46" />
      <line x1="30" y1="36" x2="130" y2="36" stroke="#e9c46a" strokeWidth={4} strokeLinecap="round" strokeDasharray="0.01 5.46" />
      <line x1="30" y1="36" x2="130" y2="36" stroke="#1a1c22" strokeWidth={1.5} strokeLinecap="round" strokeDasharray="0.01 5.46" />
      <rect x="5" y="40" width="24" height="26" rx="2" fill="#c7ccd4" />
      <rect x="9" y="46" width="16" height="14" rx="1" fill="#1b1c21" />
      <rect x="140" y="42" width="10" height="24" rx="1.5" fill="#e8eaee" />
      <rect x="143" y="46" width="4" height="16" rx="1" fill="#1b1c21" />
      <rect x="56" y="42" width="28" height="28" rx="2" fill="#c7ccd4" />
      <rect x="60" y="46" width="20" height="20" rx="1.5" fill="#aeb4be" />
      <rect x="92" y="46" width="12" height="10" rx="1.5" fill="#15161b" />
      <rect x="92" y="60" width="12" height="8" rx="1.5" fill="#15161b" />
      <rect x="34" y="76" width="24" height="13" rx="2" fill="#c7ccd4" />
      <rect x="39" y="81" width="14" height="3" rx="1" fill="#6a707c" />
      <rect x="86" y="76" width="16" height="13" rx="2" fill="#c7ccd4" />
      <rect x="89" y="81" width="10" height="3" rx="1" fill="#6a707c" />
      <rect x="110" y="76" width="16" height="13" rx="2" fill="#c7ccd4" />
      <rect x="113" y="81" width="10" height="3" rx="1" fill="#6a707c" />
    </>
  ),
  "teensy-4-0": (
    <>
      <rect x="10" y="18" width="140" height="70" rx="5" fill="#103f2f" />
      <rect x="10" y="14" width="140" height="70" rx="5" fill="#1f6b4f" />
      <line x1="18" y1="22" x2="144" y2="22" stroke="#e9c46a" strokeWidth={7} strokeLinecap="round" strokeDasharray="0.01 9.7" />
      <line x1="18" y1="22" x2="144" y2="22" stroke="#103f2f" strokeWidth={2.6} strokeLinecap="round" strokeDasharray="0.01 9.7" />
      <line x1="18" y1="76" x2="144" y2="76" stroke="#e9c46a" strokeWidth={7} strokeLinecap="round" strokeDasharray="0.01 9.7" />
      <line x1="18" y1="76" x2="144" y2="76" stroke="#103f2f" strokeWidth={2.6} strokeLinecap="round" strokeDasharray="0.01 9.7" />
      <rect x="3" y="37" width="24" height="26" rx="2" fill="#c7ccd4" />
      <rect x="7" y="42" width="16" height="16" rx="1" fill="#a3a9b3" />
      <rect x="34" y="43" width="12" height="12" rx="2" fill="#c7ccd4" />
      <circle cx="40" cy="49" r="3" fill="#33363f" />
      <rect x="48" y="60" width="14" height="6" rx="3" fill="#c7ccd4" />
      <rect x="64" y="32" width="36" height="34" rx="2" fill="#15161b" />
      <circle cx="69" cy="37" r="1.8" fill="#33363f" />
      <rect x="110" y="38" width="16" height="14" rx="1.5" fill="#15161b" />
      <rect x="110" y="56" width="16" height="10" rx="1.5" fill="#15161b" />
      <rect x="134" y="44" width="7" height="5" rx="1" fill="#ffd166" />
    </>
  ),
  "a4988-driver": (
    <>
      <rect x="23" y="14" width="114" height="86" rx="4" fill="#14151a" />
      <rect x="23" y="10" width="114" height="86" rx="4" fill="#2c2f37" />
      <line x1="30" y1="17" x2="132" y2="17" stroke="#e9c46a" strokeWidth={8} strokeLinecap="round" strokeDasharray="0.01 14.5" />
      <line x1="30" y1="17" x2="132" y2="17" stroke="#14151a" strokeWidth={3} strokeLinecap="round" strokeDasharray="0.01 14.5" />
      <line x1="30" y1="89" x2="132" y2="89" stroke="#e9c46a" strokeWidth={8} strokeLinecap="round" strokeDasharray="0.01 14.5" />
      <line x1="30" y1="89" x2="132" y2="89" stroke="#14151a" strokeWidth={3} strokeLinecap="round" strokeDasharray="0.01 14.5" />
      <rect x="36" y="36" width="38" height="38" rx="3" fill="#101114" />
      <rect x="40" y="40" width="30" height="30" rx="2" fill="none" stroke="#3b3f48" strokeWidth={1.5} />
      <circle cx="44" cy="44" r="2" fill="#4a4d57" />
      <circle cx="106" cy="52" r="14" fill="#c7ccd4" />
      <circle cx="106" cy="52" r="10" fill="#aeb4be" />
      <line x1="99" y1="58" x2="113" y2="46" stroke="#2c2f37" strokeWidth={3} strokeLinecap="round" />
      <circle cx="86" cy="72" r="9" fill="#c9ccd4" />
      <path d="M79 72 h14 M86 65 v14" stroke="#9aa0ab" strokeWidth={1.6} />
      <rect x="80" y="30" width="10" height="6" rx="1" fill="#c9a36b" />
      <rect x="44" y="78" width="10" height="6" rx="1" fill="#c9a36b" />
    </>
  ),
  "l298n-driver": (
    <>
      <rect x="36" y="12" width="88" height="88" rx="4" fill="#8f2129" />
      <rect x="36" y="8" width="88" height="88" rx="4" fill="#d23a43" />
      <rect x="64" y="14" width="32" height="42" rx="2" fill="#1b1c21" />
      <line x1="70.5" y1="18" x2="70.5" y2="52" stroke="#454851" strokeWidth={2.4} />
      <line x1="77" y1="18" x2="77" y2="52" stroke="#454851" strokeWidth={2.4} />
      <line x1="83.5" y1="18" x2="83.5" y2="52" stroke="#454851" strokeWidth={2.4} />
      <line x1="90" y1="18" x2="90" y2="52" stroke="#454851" strokeWidth={2.4} />
      <rect x="40" y="16" width="18" height="34" rx="2" fill="#2563bd" />
      <rect x="40" y="16" width="18" height="30" rx="2" fill="#4a93f0" />
      <circle cx="49" cy="25" r="5.5" fill="#d9dde4" />
      <line x1="45.5" y1="25" x2="52.5" y2="25" stroke="#8f95a0" strokeWidth={1.6} />
      <circle cx="49" cy="41" r="5.5" fill="#d9dde4" />
      <line x1="45.5" y1="41" x2="52.5" y2="41" stroke="#8f95a0" strokeWidth={1.6} />
      <rect x="102" y="16" width="18" height="34" rx="2" fill="#2563bd" />
      <rect x="102" y="16" width="18" height="30" rx="2" fill="#4a93f0" />
      <circle cx="111" cy="25" r="5.5" fill="#d9dde4" />
      <line x1="107.5" y1="25" x2="114.5" y2="25" stroke="#8f95a0" strokeWidth={1.6} />
      <circle cx="111" cy="41" r="5.5" fill="#d9dde4" />
      <line x1="107.5" y1="41" x2="114.5" y2="41" stroke="#8f95a0" strokeWidth={1.6} />
      <rect x="62" y="62" width="36" height="18" rx="2" fill="#2563bd" />
      <rect x="62" y="62" width="36" height="15" rx="2" fill="#4a93f0" />
      <circle cx="68" cy="70" r="5" fill="#d9dde4" />
      <line x1="64.8" y1="70" x2="71.2" y2="70" stroke="#8f95a0" strokeWidth={1.6} />
      <circle cx="80" cy="70" r="5" fill="#d9dde4" />
      <line x1="76.8" y1="70" x2="83.2" y2="70" stroke="#8f95a0" strokeWidth={1.6} />
      <circle cx="92" cy="70" r="5" fill="#d9dde4" />
      <line x1="88.8" y1="70" x2="95.2" y2="70" stroke="#8f95a0" strokeWidth={1.6} />
      <rect x="42" y="56" width="12" height="5" rx="1" fill="#15161b" />
      <rect x="42" y="64" width="12" height="5" rx="1" fill="#15161b" />
      <rect x="42" y="72" width="12" height="5" rx="1" fill="#15161b" />
      <rect x="106" y="56" width="12" height="5" rx="1" fill="#15161b" />
      <rect x="106" y="64" width="12" height="5" rx="1" fill="#15161b" />
      <rect x="106" y="72" width="12" height="5" rx="1" fill="#15161b" />
      <rect x="46" y="83" width="68" height="9" rx="1.5" fill="#1b1c21" />
      <line x1="49" y1="87.5" x2="111" y2="87.5" stroke="#d8b25a" strokeWidth={3} strokeDasharray="3 3.6" />
    </>
  ),
  "battery-9v": (
    <>
      <rect x="23" y="17" width="114" height="79" rx="12" fill="#6e4515" />
      <rect x="23" y="12" width="114" height="79" rx="12" fill="#d68a2f" />
      <rect x="29" y="18" width="102" height="67" rx="8" fill="#23252b" />
      <polygon points="36,51.5 46,34.2 66,34.2 76,51.5 66,68.8 46,68.8" fill="#c7ccd4" />
      <polygon points="43,51.5 49.5,40.2 62.5,40.2 69,51.5 62.5,62.8 49.5,62.8" fill="#9aa0ab" />
      <circle cx="56" cy="51.5" r="5" fill="#23252b" />
      <circle cx="106" cy="51.5" r="14" fill="#c7ccd4" />
      <circle cx="106" cy="51.5" r="8.5" fill="#9aa0ab" />
      <circle cx="106" cy="51.5" r="3.5" fill="#e8eaee" />
      <text x="56" y="30" fontSize={10} fontWeight={700} fontFamily="-apple-system, sans-serif" fill="#c7ccd4" textAnchor="middle">−</text>
      <text x="106" y="30" fontSize={10} fontWeight={700} fontFamily="-apple-system, sans-serif" fill="#c7ccd4" textAnchor="middle">+</text>
      <text x="80" y="80" fontSize={9} fontWeight={700} fontFamily="-apple-system, sans-serif" fill="#d68a2f" textAnchor="middle">9V</text>
    </>
  ),
  "holder-18650": (
    <>
      <path d="M122 68 v14 q0 10 10 10 h14" fill="none" stroke="#e5484d" strokeWidth={3.5} strokeLinecap="round" />
      <path d="M130 68 v10 q0 8 8 8 h10" fill="none" stroke="#2a2c33" strokeWidth={3.5} strokeLinecap="round" />
      <rect x="10" y="38" width="130" height="36" rx="5" fill="#17181d" />
      <rect x="10" y="34" width="130" height="36" rx="5" fill="#2c2f37" />
      <rect x="14" y="46" width="8" height="12" rx="1.5" fill="#c7ccd4" />
      <rect x="128" y="46" width="8" height="12" rx="1.5" fill="#c7ccd4" />
      <rect x="20" y="47" width="10" height="10" rx="2" fill="#c7ccd4" />
      <rect x="28" y="40" width="94" height="24" rx="6" fill="#2f9e63" />
      <rect x="28" y="40" width="10" height="24" rx="5" fill="#c7ccd4" />
      <rect x="32" y="40" width="6" height="24" fill="#c7ccd4" />
      <rect x="114" y="40" width="8" height="24" rx="4" fill="#b9bdc6" />
      <rect x="114" y="40" width="4" height="24" fill="#b9bdc6" />
      <text x="76" y="56" fontSize={9} fontWeight={700} fontFamily="-apple-system, sans-serif" fill="#ffffff" textAnchor="middle">3.7V</text>
      <text x="18" y="44" fontSize={8} fontWeight={700} fontFamily="-apple-system, sans-serif" fill="#9aa0ad" textAnchor="middle">+</text>
      <text x="132" y="44" fontSize={8} fontWeight={700} fontFamily="-apple-system, sans-serif" fill="#9aa0ad" textAnchor="middle">−</text>
    </>
  ),
  "lipo-battery": (
    <>
      <rect x="10" y="32" width="112" height="54" rx="5" fill="#9aa0ab" />
      <rect x="10" y="28" width="112" height="54" rx="5" fill="#d4d8df" />
      <rect x="10" y="28" width="7" height="54" rx="3.5" fill="#b6bcc6" />
      <rect x="110" y="28" width="12" height="54" rx="4" fill="#b6bcc6" />
      <rect x="24" y="36" width="76" height="38" rx="4" fill="#2563bd" />
      <text x="62" y="56" fontSize={14} fontWeight={700} fontFamily="-apple-system, sans-serif" fill="#ffffff" textAnchor="middle">3.7V</text>
      <text x="62" y="69" fontSize={8} fontWeight={700} fontFamily="-apple-system, sans-serif" fill="#cfe0f7" textAnchor="middle">1S</text>
      <rect x="118" y="44" width="9" height="22" rx="1.5" fill="#e0a43a" />
      <line x1="126" y1="49" x2="142" y2="49" stroke="#e5484d" strokeWidth={3.5} strokeLinecap="round" />
      <line x1="126" y1="61" x2="142" y2="61" stroke="#2a2c33" strokeWidth={3.5} strokeLinecap="round" />
      <rect x="138" y="40" width="16" height="30" rx="3" fill="#f4f5f8" stroke="#00000022" strokeWidth={1} />
      <rect x="146" y="47" width="6" height="4" rx="1" fill="#e9c46a" />
      <rect x="146" y="59" width="6" height="4" rx="1" fill="#e9c46a" />
    </>
  ),
  "tp4056-charger": (
    <>
      <rect x="14" y="16" width="132" height="80" rx="4" fill="#1a4f97" />
      <rect x="14" y="12" width="132" height="80" rx="4" fill="#2468c4" />
      <rect x="5" y="32" width="32" height="40" rx="5" fill="#c7ccd4" />
      <rect x="9" y="38" width="24" height="28" rx="3" fill="#a3a9b3" />
      <rect x="5" y="44" width="3" height="16" rx="1" fill="#6a707c" />
      <line x1="59" y1="38" x2="59" y2="64" stroke="#c7ccd4" strokeWidth={3} strokeDasharray="2 2.6" />
      <line x1="91" y1="38" x2="91" y2="64" stroke="#c7ccd4" strokeWidth={3} strokeDasharray="2 2.6" />
      <rect x="62" y="36" width="26" height="30" rx="2" fill="#15161b" />
      <circle cx="67" cy="41" r="1.8" fill="#33363f" />
      <rect x="66" y="20" width="10" height="6" rx="1.5" fill="#7ae582" />
      <rect x="66" y="76" width="10" height="6" rx="1.5" fill="#ff6b6b" />
      <rect x="100" y="24" width="14" height="9" rx="1" fill="#15161b" />
      <rect x="100" y="70" width="18" height="10" rx="1" fill="#15161b" />
      <rect x="100" y="44" width="12" height="6" rx="1" fill="#c9a36b" />
      <rect x="100" y="54" width="12" height="6" rx="1" fill="#c9a36b" />
      <circle cx="48" cy="22" r="6" fill="#e9c46a" />
      <circle cx="48" cy="22" r="2.4" fill="#1a1c22" />
      <circle cx="48" cy="82" r="6" fill="#e9c46a" />
      <circle cx="48" cy="82" r="2.4" fill="#1a1c22" />
      <circle cx="134" cy="22" r="6" fill="#e9c46a" />
      <circle cx="134" cy="22" r="2.4" fill="#1a1c22" />
      <circle cx="134" cy="42" r="6" fill="#e9c46a" />
      <circle cx="134" cy="42" r="2.4" fill="#1a1c22" />
      <circle cx="134" cy="62" r="6" fill="#e9c46a" />
      <circle cx="134" cy="62" r="2.4" fill="#1a1c22" />
      <circle cx="134" cy="82" r="6" fill="#e9c46a" />
      <circle cx="134" cy="82" r="2.4" fill="#1a1c22" />
    </>
  ),
  "dc-jack": (
    <>
      <rect x="48" y="66" width="8" height="30" rx="1.5" fill="#d8b25a" />
      <rect x="78" y="66" width="8" height="30" rx="1.5" fill="#d8b25a" />
      <rect x="108" y="66" width="8" height="30" rx="1.5" fill="#d8b25a" />
      <rect x="24" y="14" width="112" height="64" rx="6" fill="#15161b" />
      <rect x="24" y="10" width="112" height="64" rx="6" fill="#2a2c33" />
      <rect x="62" y="14" width="68" height="12" rx="4" fill="#3b3e48" />
      <rect x="24" y="24" width="34" height="36" rx="6" fill="#0e0f12" />
      <line x1="29" y1="42" x2="54" y2="42" stroke="#c7ccd4" strokeWidth={6} strokeLinecap="round" />
      <text x="96" y="52" fontSize={9} fontWeight={700} fontFamily="ui-monospace, Menlo, monospace" fill="#9aa0ad" textAnchor="middle">DC</text>
    </>
  ),
  "relay-module": (
    <>
      <rect x="10" y="18" width="140" height="73" rx="4" fill="#165a39" />
      <rect x="10" y="14" width="140" height="73" rx="4" fill="#23874f" />
      <rect x="14" y="36" width="10" height="28" rx="1.5" fill="#1b1c21" />
      <line x1="19" y1="40" x2="19" y2="60" stroke="#d8b25a" strokeWidth={3.5} strokeDasharray="3 4.1" />
      <rect x="28" y="28" width="9" height="14" rx="1" fill="#15161b" />
      <rect x="28" y="58" width="9" height="9" rx="1" fill="#15161b" />
      <rect x="40" y="30" width="66" height="52" rx="3" fill="#1a4a94" />
      <rect x="40" y="26" width="66" height="52" rx="3" fill="#2f79e0" />
      <text x="73" y="48" fontSize={12} fontWeight={700} fontFamily="-apple-system, sans-serif" fill="#ffffff" textAnchor="middle">10A</text>
      <text x="73" y="62" fontSize={8} fontWeight={700} fontFamily="-apple-system, sans-serif" fill="#cfe0f7" textAnchor="middle">5V</text>
      <rect x="114" y="24" width="32" height="54" rx="2" fill="#2563bd" />
      <rect x="114" y="24" width="32" height="50" rx="2" fill="#4a93f0" />
      <circle cx="130" cy="36" r="5.5" fill="#d9dde4" />
      <line x1="126.5" y1="36" x2="133.5" y2="36" stroke="#8f95a0" strokeWidth={1.6} />
      <circle cx="130" cy="51" r="5.5" fill="#d9dde4" />
      <line x1="126.5" y1="51" x2="133.5" y2="51" stroke="#8f95a0" strokeWidth={1.6} />
      <circle cx="130" cy="66" r="5.5" fill="#d9dde4" />
      <line x1="126.5" y1="66" x2="133.5" y2="66" stroke="#8f95a0" strokeWidth={1.6} />
      <rect x="50" y="79" width="9" height="5" rx="1.5" fill="#ff6b6b" />
      <rect x="64" y="79" width="9" height="5" rx="1.5" fill="#7ae582" />
      <rect x="84" y="79" width="14" height="5" rx="1" fill="#15161b" />
    </>
  ),
};
