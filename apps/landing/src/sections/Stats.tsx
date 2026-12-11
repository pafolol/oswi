import { BlurFade } from "@/components/ui/blur-fade";
import { NumberTicker } from "@/components/ui/number-ticker";

const STATS = [
  { value: 10, label: "mascotas en tu equipo" },
  { value: 74, label: "piezas en 3D en el iPhone" },
  { value: 31, label: "conexiones revisadas en el rover de ejemplo" },
  { value: 58, label: "pasos en su guía de armado" },
];

export function Stats() {
  return (
    <section aria-label="En números" className="bg-ink text-white">
      <ul className="mx-auto grid max-w-(--page) list-none grid-cols-2 gap-x-5 gap-y-8 p-0 px-[max(5vw,16px)] py-[34px] min-[760px]:grid-cols-4">
        {STATS.map((s, i) => (
          <li key={s.label} className="min-[760px]:border-l min-[760px]:border-white/10 min-[760px]:pl-6 min-[760px]:first:border-l-0 min-[760px]:first:pl-0">
            <BlurFade inView delay={i * 0.12} direction="up" offset={12}>
              <b className="block font-display text-[clamp(30px,3.4vw,42px)] leading-none font-black text-yel">
                <span aria-hidden="true">
                  <NumberTicker value={s.value} delay={0.15 + i * 0.12} className="tracking-normal" />
                </span>
                <span className="sr-only">{s.value}</span>
              </b>
              <span className="mt-1.5 block text-[15px] text-[#c9c6d8]">{s.label}</span>
            </BlurFade>
          </li>
        ))}
      </ul>
    </section>
  );
}
