import { Check, Minus } from "lucide-react";
import { BlurFade } from "@/components/ui/blur-fade";
import { AVAILABILITY_LABEL, COMMUNITY, DEMO_NOTE, PLANS, ROWS, type Cell, type Plan } from "@/data/plans";
import { cn } from "@/lib/utils";

const TONE: Record<Plan["tone"], string> = {
  chief: "bg-chief shadow-[0_6px_0_var(--color-chief-d)]",
  mechanical: "bg-mechanical shadow-[0_6px_0_var(--color-mechanical-d)]",
  firmware: "bg-firmware shadow-[0_6px_0_var(--color-firmware-d)]",
  quality: "bg-quality shadow-[0_6px_0_var(--color-quality-d)]",
};

function PriceLine({ plan }: { plan: Plan }) {
  const p = plan.price;
  return p ? (
    <p className="font-display text-[30px] leading-none font-black">
      {p.amount} <span className="text-base font-extrabold">{p.currency}</span>{" "}
      <span className="text-[15px] font-semibold text-soft">{p.period}</span>
    </p>
  ) : (
    <p className="font-display text-[22px] leading-none font-black">Precio por definir</p>
  );
}

function CellMark({ v, plan }: { v: Cell; plan: string }) {
  if (typeof v === "string" && v !== "proximamente") return <span className="font-display font-extrabold">{v}</span>;
  if (v === "proximamente")
    return <span className="rounded-full bg-yel/60 px-2 py-0.5 text-[12px] font-bold">Pronto</span>;
  return v ? (
    <>
      <Check aria-hidden="true" className="mx-auto size-5 text-pur" strokeWidth={3} />
      <span className="sr-only">Incluido en {plan}</span>
    </>
  ) : (
    <>
      <Minus aria-hidden="true" className="mx-auto size-5 text-soft/50" />
      <span className="sr-only">No aplica en {plan}</span>
    </>
  );
}

export function Pricing() {
  return (
    <section id="precios" className="pt-0 pb-[clamp(56px,8vw,112px)]">
      <div className="mx-auto max-w-(--page) px-[max(5vw,16px)]">
        <BlurFade inView offset={10} direction="up">
          <p className="mb-2.5 font-display text-[15px] font-extrabold text-pur">Precios</p>
          <h2 className="text-[clamp(32px,4vw,48px)]">Tú eliges quién pone la inteligencia.</h2>
          <p className="mt-3 max-w-[40em] text-soft">
            Empieza gratis con tus propias herramientas, o deja que OSWI Cloud ponga los modelos y hasta el servidor donde trabajan tus
            agentes. {DEMO_NOTE}
          </p>
        </BlurFade>

        <ul className="mt-9 grid list-none grid-cols-1 gap-6 p-0 min-[700px]:grid-cols-2 min-[1180px]:grid-cols-4">
          {PLANS.map((plan, i) => (
            <li key={plan.id}>
              <BlurFade inView delay={i * 0.08} direction="up" offset={14} className="h-full">
                <article
                  aria-labelledby={`plan-${plan.id}`}
                  className={cn("flex h-full flex-col gap-4 rounded-3xl p-6", TONE[plan.tone])}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 id={`plan-${plan.id}`} className="text-[26px]">
                      {plan.name}
                    </h3>
                    {plan.highlight && <span className="rounded-full bg-ink px-3 py-1 text-[13px] font-bold text-white">{plan.highlight}</span>}
                    <span
                      className={cn(
                        "rounded-full px-3 py-1 text-[13px] font-bold",
                        plan.availability === "disponible" ? "bg-white text-pur-d" : "bg-yel text-ink",
                      )}
                    >
                      {AVAILABILITY_LABEL[plan.availability]}
                    </span>
                  </div>
                  <p className="text-[16px] text-ink/80">{plan.tagline}</p>
                  <PriceLine plan={plan} />
                  <dl className="m-0 space-y-2 text-[15px]">
                    <div>
                      <dt className="font-bold">Tú pagas</dt>
                      <dd className="m-0 text-ink/80">{plan.youPay}</dd>
                    </div>
                    {plan.credits && (
                      <div>
                        <dt className="font-bold">Créditos</dt>
                        <dd className="m-0 text-ink/80">{plan.credits}</dd>
                      </div>
                    )}
                  </dl>
                  <ul className="m-0 mt-auto list-none space-y-2 p-0 text-[15px]">
                    {plan.points.map((pt) => (
                      <li key={pt} className="flex gap-2">
                        <Check aria-hidden="true" className="mt-1 size-4 shrink-0 text-pur-d" strokeWidth={3} />
                        {pt}
                      </li>
                    ))}
                  </ul>
                </article>
              </BlurFade>
            </li>
          ))}
        </ul>

        <BlurFade inView offset={12} direction="up" className="mt-12">
          <div
            tabIndex={0}
            role="region"
            aria-label="Comparación de planes"
            className="overflow-x-auto rounded-2xl border border-line outline-none focus-visible:ring-[3px] focus-visible:ring-pur"
          >
            <table className="w-full min-w-[760px] border-collapse text-left text-[15px]">
              <caption className="sr-only">Qué incluye cada plan</caption>
              <thead>
                <tr className="bg-lav">
                  <th scope="col" className="p-3.5 font-display font-extrabold">
                    Función
                  </th>
                  {PLANS.map((p) => (
                    <th key={p.id} scope="col" className="w-[120px] p-3.5 text-center font-display font-extrabold">
                      {p.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ROWS.map((r) => (
                  <tr key={r.label} className="border-t border-line">
                    <th scope="row" className="p-3.5 font-normal">
                      {r.label}
                    </th>
                    {r.values.map((v, i) => (
                      <td key={PLANS[i].id} className="p-3.5 text-center">
                        <CellMark v={v} plan={PLANS[i].name} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </BlurFade>

        <BlurFade inView offset={12} direction="up" className="mt-12">
          <div id="comunidad" className="grid gap-8 rounded-3xl bg-ink p-[clamp(24px,4vw,48px)] text-white min-[900px]:grid-cols-[minmax(0,4fr)_minmax(0,7fr)]">
            <div>
              <h3 className="text-[clamp(28px,3.2vw,38px)] text-yel">{COMMUNITY.title}</h3>
              <p className="mt-3 text-[17px] text-[#c9c6d8]">{COMMUNITY.intro}</p>
            </div>
            <ol className="m-0 grid list-none gap-x-6 gap-y-5 p-0 min-[600px]:grid-cols-2">
              {COMMUNITY.steps.map((s) => (
                <li key={s.title}>
                  <b className="font-display text-[18px] font-extrabold">{s.title}</b>
                  <p className="mt-1 text-[15px] text-[#c9c6d8]">{s.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </BlurFade>
      </div>
    </section>
  );
}
