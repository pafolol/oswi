import type { CSSProperties, ReactNode } from "react";
import { AbsoluteFill, Img, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Pet, roles, type Role } from "./Pet";
import { Backdrop, Caption, Panel, Talker, display, usePop } from "./ui";

export const FPS = 30;
const s = (seconds: number) => Math.round(seconds * FPS);
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const lilac = "#b9a8ff";

// Clips come from footage/cut.sh. Each one is cut longer than the shot that shows it.
type ClipName = "budgetq" | "circuit" | "team" | "code" | "case" | "chat" | "fixteam" | "alert" | "fixed" | "shop" | "pieces" | "guide" | "home" | "stool" | "cutlist" | "tools" | "catalog" | "stoolguide" | "rover3d" | "roverteam" | "battery" | "publish" | "gallery" | "fork" | "iosscan" | "iosar" | "ioslupa";

function Clip({ name, position = "50% 50%" }: { name: ClipName; position?: string }) {
  return <OffthreadVideo muted src={staticFile(`clips/${name}.mp4`)} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: position, display: "block" }} />;
}

/** The finished enclosure: one clean frame of the run, used to open and to close. */
function Station() {
  return <Img src={staticFile("img/station.jpg")} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />;
}

/** Fades a scene in over its first frames and out over its last. */
function Scene({ children, length }: { children: ReactNode; length: number }) {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, 6, length - 6, length], [0, 1, 1, 0], clamp);
  return <AbsoluteFill style={{ opacity }}>{children}</AbsoluteFill>;
}

function At({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  return <div style={{ position: "absolute", left: x, top: y }}>{children}</div>;
}

/** Bottom strip, below every panel: one mascot line at a time, never on top of the work. */
function Strip({ children }: { children: ReactNode }) {
  return <div style={{ position: "absolute", left: 50, bottom: 14, zIndex: 5 }}>{children}</div>;
}

/** 0→1→0 while the frame is inside [from, to]. */
function useWindow(from: number, to: number) {
  const frame = useCurrentFrame();
  return interpolate(frame, [from, from + 8, to - 8, to], [0, 1, 1, 0], clamp);
}

// The wall of windows, shared by the opening and the mosaic ------------------------

const W = 630;
const H = 420;
const cell = {
  circuit: { left: 40, top: 24, width: W, height: H },
  team: { left: 686, top: 24, width: W, height: H },
  code: { left: 40, top: 460, width: W, height: H },
  model: { left: 686, top: 460, width: W, height: H },
  chat: { left: 1332, top: 24, width: 548, height: 856 },
};

// 1. The result first, then the team behind it ---------------------------------------

const request = "«Una estación de clima para mi escritorio»";

function Hook() {
  const frame = useCurrentFrame();
  const shrink = interpolate(frame, [s(2.5), s(3.3)], [0, 1], { ...clamp, easing: (t) => t * t * (3 - 2 * t) });
  const big = { left: 420, top: 250, width: 1080, height: 720 };
  const rect = {
    left: big.left + (cell.model.left - big.left) * shrink,
    top: big.top + (cell.model.top - big.top) * shrink,
    width: big.width + (W - big.width) * shrink,
    height: big.height + (H - big.height) * shrink,
  };
  const intro = interpolate(frame, [s(2.4), s(2.8)], [1, 0], clamp);
  const others = s(2.8);
  return (
    <AbsoluteFill>
      <div style={{ position: "absolute", left: 0, right: 0, top: 40, opacity: intro }}>
        <Caption size={50} style={{ color: lilac, fontWeight: 700 }}>
          Alguien le pidió a OSWI:
        </Caption>
        <div style={{ fontFamily: display, fontWeight: 800, fontSize: 80, letterSpacing: -1.5, color: "#fff", textAlign: "center", marginTop: 8 }}>
          {request}
        </div>
      </div>
      <Panel at={others} label="Circuito" color={roles.electronics.hex} style={cell.circuit}>
        <Clip name="circuit" />
      </Panel>
      <Panel at={others + 5} label="Equipo" color={roles.chief.hex} style={cell.team}>
        <Clip name="team" />
      </Panel>
      <Panel at={others + 10} label="Código" labelRight color={roles.firmware.hex} style={cell.code}>
        <Clip name="code" />
      </Panel>
      <Panel at={others + 15} label="En vivo" color="#181a2e" style={cell.chat}>
        <Clip name="chat" position="50% 100%" />
      </Panel>
      <Panel at={2} ring={shrink < 1 ? roles.mechanical.hex : undefined} label={shrink === 1 ? "Modelo 3D" : undefined} color={roles.mechanical.hex} style={rect}>
        <Station />
      </Panel>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 44 }}>
        <Caption at={s(3.5)} size={84}>
          Y un equipo de agentes de IA <span style={{ color: lilac }}>la diseñó.</span>
        </Caption>
      </div>
    </AbsoluteFill>
  );
}

// 2. The team: all ten agents, each with its job ------------------------------------------

const specialists: [Role, string][] = [
  ["electronics", "Cables y circuito"],
  ["mechanical", "Carcasa y chasis"],
  ["firmware", "El programa"],
  ["quality", "Revisa todo"],
  ["economist", "Precios y tiendas"],
];
const makers: [Role, string][] = [
  ["woodworking", "Madera"],
  ["metalworking", "Metal"],
  ["textile", "Tela"],
  ["plastic", "Impresión 3D"],
];

function Member({ role, job, at, index }: { role: Role; job: string; at: number; index: number }) {
  const pop = usePop(at, 9);
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, width: 270, transform: `scale(${pop})`, transformOrigin: "50% 100%" }}>
      <Pet role={role} size={170} mood="happy" seed={index + 1} />
      <div style={{ fontFamily: display, fontWeight: 800, fontSize: 28, color: "#fff", background: roles[role].hex, padding: "4px 20px", borderRadius: 999 }}>{roles[role].name}</div>
      <div style={{ fontFamily: display, fontWeight: 700, fontSize: 26, color: "#d9dcf5" }}>{job}</div>
    </div>
  );
}

function Team() {
  return (
    <AbsoluteFill>
      <At x={170} y={30}>
        <Talker role="chief" size={250} font={64} width={900} at={4} text="Yo coordino. Y somos diez." />
      </At>
      {[specialists, makers].map((row, r) => (
        <div key={r} style={{ position: "absolute", left: 0, right: 0, top: 310 + r * 290, display: "flex", justifyContent: "center", gap: 40 }}>
          {row.map(([role, job], i) => (
            <Member key={role} role={role} job={job} index={r * 5 + i} at={s(1.2) + (r * 5 + i) * 7} />
          ))}
        </div>
      ))}
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 40 }}>
        <Caption at={s(4)} size={84}>
          Diez agentes. <span style={{ color: lilac }}>Cada uno con su chamba.</span>
        </Caption>
      </div>
    </AbsoluteFill>
  );
}

// 3. It asks before it builds -----------------------------------------------------------

function Questions() {
  const answered = s(2.7);
  return (
    <AbsoluteFill>
      <Panel at={2} style={{ left: 670, top: 50, width: 1200, height: 800 }}>
        <Clip name="budgetq" />
      </Panel>
      <At x={48} y={450}>
        <Talker role="chief" size={200} font={50} width={390} at={8} until={answered} text="¿Cuál es tu tope?" />
      </At>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 44 }}>
        <Caption at={answered} size={92}>
          Primero pregunta. <span style={{ color: lilac }}>Tope: 30 USD.</span>
        </Caption>
      </div>
    </AbsoluteFill>
  );
}

// 4. The mosaic: every window live, one agent explaining at a time ------------------------

function Mosaic() {
  const beats = { circuit: [s(2), s(5.6)], code: [s(5.6), s(9.2)], model: [s(9.2), s(12.8)] } as const;
  const circuit = useWindow(...beats.circuit);
  const code = useWindow(...beats.code);
  const model = useWindow(...beats.model);
  const any = Math.max(circuit, code, model);
  return (
    <AbsoluteFill>
      <Panel at={0} label="Circuito" color={roles.electronics.hex} focus={circuit} dim={any - circuit} style={cell.circuit}>
        <Clip name="circuit" />
      </Panel>
      <Panel at={6} label="Equipo" color={roles.chief.hex} dim={any} style={cell.team}>
        <Clip name="team" />
      </Panel>
      <Panel at={12} label="Código" labelRight color={roles.firmware.hex} focus={code} dim={any - code} style={cell.code}>
        <Clip name="code" />
      </Panel>
      <Panel at={18} label="Modelo 3D" color={roles.mechanical.hex} focus={model} dim={any - model} style={cell.model}>
        <Clip name="case" />
      </Panel>
      <Panel at={24} label="En vivo" color="#181a2e" dim={any * 0.5} style={cell.chat}>
        <Clip name="chat" position="50% 100%" />
      </Panel>
      <Strip>
        <Talker role="electronics" size={170} font={50} lift={0.07} width={1500} at={beats.circuit[0]} until={beats.circuit[1]} text="Conecto el sensor y la pantalla al ESP32." />
        <Talker role="firmware" size={170} font={50} lift={0.07} width={1500} at={beats.code[0]} until={beats.code[1]} text="Escribí el código para mostrar temperatura y humedad." seed={2} />
        <Talker role="mechanical" size={170} font={50} lift={0.07} width={1500} at={beats.model[0]} until={beats.model[1]} text="Y yo diseño la carcasa para imprimirla en 3D." seed={3} />
      </Strip>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 50 }}>
        <Caption at={s(13)} size={92}>
          Un circuito, un programa <span style={{ color: lilac }}>y una carcasa.</span>
        </Caption>
      </div>
    </AbsoluteFill>
  );
}

// 5. It checks itself: the app's own messages are the proof ---------------------------------

function Review() {
  const frame = useCurrentFrame();
  const fix = s(3.4);
  // The alert fills the screen first; when the fix lands it moves aside for the finished task board.
  const move = interpolate(frame, [fix, fix + 12], [0, 1], { ...clamp, easing: (t) => t * t * (3 - 2 * t) });
  const proof: CSSProperties = { left: 520 + (1090 - 520) * move, top: 30 + 10 * move, width: 880 + (790 - 880) * move, height: 780 + (700 - 780) * move };
  return (
    <AbsoluteFill>
      <Sequence from={fix} layout="none">
        <Panel at={4} label="Equipo" color={roles.chief.hex} style={{ left: 40, top: 40, width: 1020, height: 680 }}>
          <Clip name="fixteam" />
        </Panel>
      </Sequence>
      <Panel at={2} ring={frame < fix ? "#f0505f" : "#0ca678"} style={proof}>
        <Clip name="alert" />
        <Sequence from={fix} layout="none">
          <div style={{ position: "absolute", inset: 0 }}>
            <Clip name="fixed" />
          </div>
        </Sequence>
      </Panel>
      <Strip>
        <Talker role="chief" size={200} font={56} lift={0.2} width={1500} at={8} until={fix} text="La revisión encontró un problema." />
        <Talker role="mechanical" size={200} font={56} lift={0.2} width={1500} at={fix} until={s(7)} mood="happy" text="Listo. Moví tres piezas." seed={2} />
      </Strip>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 70 }}>
        <Caption at={s(7.1)} size={84}>
          Mecánica lo corrigió <span style={{ color: "#7ee0b8" }}>sin que se lo pidieran.</span>
        </Caption>
      </div>
    </AbsoluteFill>
  );
}

// 6–7. One window at a time, each explained by the agent that owns it --------------------------

type Shot = { length: number; clip: ClipName; label: string; role: Role; text: string };

function Shots({ shots, children }: { shots: Shot[]; children: ReactNode }) {
  let from = 0;
  return (
    <AbsoluteFill>
      <div style={{ position: "absolute", left: 60, top: 70, width: 620 }}>{children}</div>
      {shots.map((shot, i) => {
        const start = from;
        const length = s(shot.length);
        from += length;
        return (
          <Sequence key={shot.clip} from={start} durationInFrames={length}>
            <Scene length={length}>
              <Panel at={0} label={shot.label} labelRight color={roles[shot.role].hex} style={{ left: 720, top: 60, width: 1160, height: 773 }}>
                <Clip name={shot.clip} />
              </Panel>
              <Strip>
                <Talker role={shot.role} size={190} font={48} lift={0.2} width={1500} at={6} text={shot.text} seed={i} />
              </Strip>
            </Scene>
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
}

const total = (shots: Shot[]) => s(shots.reduce((sum, shot) => sum + shot.length, 0));

const beyond: Shot[] = [
  { length: 3.8, clip: "home", label: "Otra idea", role: "chief", text: "Otra frase. Con Claude Code o Codex, en piloto automático." },
  { length: 3.4, clip: "stool", label: "Mueble", role: "woodworking", text: "También hago muebles. Este banquito es de pino." },
  { length: 3, clip: "cutlist", label: "Lista de cortes", role: "woodworking", text: "Y te doy la lista de cortes para la maderería." },
  { length: 3, clip: "rover3d", label: "Robot", role: "mechanical", text: "O un rover que esquiva obstáculos." },
  { length: 3.3, clip: "roverteam", label: "Equipo", role: "quality", text: "Yo revisé su diseño, código y presupuesto." },
];

const build: Shot[] = [
  { length: 3.6, clip: "shop", label: "Tienda", role: "economist", text: "Tu tope era 30 USD. La lista sale en 35–55 USD." },
  { length: 3, clip: "stoolguide", label: "Guía de armado", role: "woodworking", text: "Te enseño a armarlo, paso a paso." },
  { length: 3, clip: "tools", label: "Mis herramientas", role: "metalworking", text: "Dinos qué herramientas tienes y diseñamos con esas." },
  { length: 3, clip: "catalog", label: "Catálogo", role: "chief", text: "Un catálogo de 165 piezas: modelos 3D y electrónica." },
  { length: 3, clip: "battery", label: "Simulación", role: "electronics", text: "Calculo cuánto dura la batería." },
  { length: 3, clip: "pieces", label: "Piezas para imprimir", role: "plastic", text: "Imprime base, tapa y soporte de pantalla." },
];

const community: Shot[] = [
  { length: 3.6, clip: "publish", label: "Publicar", role: "chief", text: "Publica tu diseño. Tú confirmas qué se sube." },
  { length: 3, clip: "gallery", label: "Comunidad", role: "quality", text: "Explora la galería: electrónica, muebles, robots." },
  { length: 3.4, clip: "fork", label: "Fork", role: "mechanical", text: "Haz fork y tus agentes lo modifican." },
];

// 8. Everything else, as a wall of chips -------------------------------------------------------

const extras: [string, Role][] = [
  ["Cambios con una frase", "chief"],
  ["Reglas eléctricas automáticas", "electronics"],
  ["Compila y carga el firmware", "firmware"],
  ["Simulación de choques y vuelco", "quality"],
  ["Medidas que cambias con un slider", "mechanical"],
  ["Archivos STL, 3MF y DXF", "plastic"],
  ["Cuadernillo en PDF", "woodworking"],
  ["Patrón de tela 1:1", "textile"],
  ["IA local o en la nube", "economist"],
  ["Comparte con un link y QR", "metalworking"],
];

function Chip({ text, role, at }: { text: string; role: Role; at: number }) {
  const pop = usePop(at, 10);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14, background: "#fff", borderRadius: 999, padding: "10px 34px 10px 14px", boxShadow: `0 14px 40px rgba(0,0,0,0.4), 0 0 0 3px ${roles[role].hex}`, transform: `scale(${pop})` }}>
      <Pet role={role} size={76} mood="happy" seed={at} />
      <div style={{ fontFamily: display, fontWeight: 800, fontSize: 46, color: "#181a2e" }}>{text}</div>
    </div>
  );
}

function Extras() {
  return (
    <AbsoluteFill>
      <div style={{ position: "absolute", left: 0, right: 0, top: 50 }}>
        <Caption size={100}>
          Y además<span style={{ color: lilac }}>…</span>
        </Caption>
      </div>
      <div style={{ position: "absolute", left: 90, right: 90, top: 230, display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "34px 30px" }}>
        {extras.map(([text, role], i) => (
          <Chip key={text} text={text} role={role} at={10 + i * 9} />
        ))}
      </div>
    </AbsoluteFill>
  );
}

// 9. On the phone -----------------------------------------------------------------------------

const phone: { length: number; clip: ClipName; text: string }[] = [
  { length: 3, clip: "iosscan", text: "Escanea el QR del proyecto." },
  { length: 5, clip: "iosar", text: "Míralo en AR, en tu casa: con medidas y por dentro." },
  { length: 5, clip: "ioslupa", text: "Lupa mágica: una foto a tu placa y te explica cada componente." },
];
const phoneLength = s(phone.reduce((sum, shot) => sum + shot.length, 0));

function Phone() {
  const pop = usePop(2, 14);
  let from = 0;
  return (
    <AbsoluteFill>
      <div
        style={{
          position: "absolute",
          left: 250,
          top: 60 + (1 - pop) * 200,
          width: 444,
          height: 960,
          borderRadius: 64,
          background: "#0a0a12",
          padding: 14,
          boxShadow: "0 50px 140px rgba(0,0,0,0.7), 0 0 0 3px rgba(255,255,255,0.18)",
          opacity: pop,
          transform: "rotate(-4deg)",
        }}
      >
        <div style={{ width: "100%", height: "100%", borderRadius: 50, overflow: "hidden", position: "relative" }}>
          {phone.map((shot) => {
            const start = from;
            from += s(shot.length);
            return (
              <Sequence key={shot.clip} from={start} durationInFrames={s(shot.length)} layout="none">
                <div style={{ position: "absolute", inset: 0 }}>
                  <Clip name={shot.clip} />
                </div>
              </Sequence>
            );
          })}
        </div>
      </div>
      <div style={{ position: "absolute", left: 820, right: 80, top: 250 }}>
        <Caption at={8} size={112} style={{ textAlign: "left" }}>
          Y también <span style={{ color: lilac }}>en iPhone.</span>
        </Caption>
        {phone.map((shot, i) => {
          const start = phone.slice(0, i).reduce((sum, p) => sum + s(p.length), 0);
          return (
            <Sequence key={shot.clip} from={start} durationInFrames={s(shot.length)} layout="none">
              <div style={{ position: "absolute", left: 0, right: 0, top: 300 }}>
                <Caption at={i === 0 ? s(0.8) : 2} size={68} style={{ textAlign: "left" }}>
                  {shot.text}
                </Caption>
              </div>
            </Sequence>
          );
        })}
      </div>
    </AbsoluteFill>
  );
}

// 10. Sign-off: the station and the ten behind it ------------------------------------------------

const everyone: Role[] = ["woodworking", "metalworking", "electronics", "mechanical", "chief", "firmware", "quality", "economist", "textile", "plastic"];

function Outro() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const title = usePop(4, 10);
  return (
    <AbsoluteFill>
      <Panel at={0} ring={roles.mechanical.hex} style={{ left: 60, top: 290, width: 700, height: 467 }}>
        <Station />
      </Panel>
      <div style={{ position: "absolute", left: 800, right: 30, top: 150, display: "flex", flexDirection: "column", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 4, height: 150 }}>
          {everyone.map((role, i) => {
            const hop = Math.max(0, Math.sin((frame / fps) * 5 - i * 0.5)) * 18;
            return (
              <div key={role} style={{ transform: `translateY(${-hop}px)` }}>
                <Pet role={role} size={role === "chief" ? 130 : 96} mood="happy" seed={i} />
              </div>
            );
          })}
        </div>
        <div style={{ fontFamily: display, fontWeight: 900, fontSize: 230, letterSpacing: -6, color: "#fff", lineHeight: 1, marginTop: 10, transform: `scale(${title})` }}>OSWI</div>
        <Caption at={8} size={58} style={{ marginTop: 22 }}>
          Una frase. Diez agentes.
          <br />
          <span style={{ color: lilac }}>Algo que sí puedes armar.</span>
        </Caption>
        <Caption size={48} style={{ marginTop: 30, color: lilac, fontWeight: 700 }}>
          oswi.pafodev.com
        </Caption>
      </div>
    </AbsoluteFill>
  );
}

// Timeline ----------------------------------------------------------------------------------------

const scenes: { length: number; render: () => ReactNode }[] = [
  { length: s(6), render: () => <Hook /> },
  { length: s(9), render: () => <Team /> },
  { length: s(5), render: () => <Questions /> },
  { length: s(16), render: () => <Mosaic /> },
  { length: s(9.5), render: () => <Review /> },
  {
    length: total(beyond),
    render: () => (
      <Shots shots={beyond}>
        <Caption size={92} style={{ textAlign: "left" }}>
          No solo <span style={{ color: lilac }}>electrónica.</span>
        </Caption>
        <Caption at={s(3.8)} size={46} style={{ textAlign: "left", marginTop: 26, fontWeight: 700 }}>
          Madera, metal, tela e impresión 3D.
        </Caption>
      </Shots>
    ),
  },
  {
    length: total(build),
    render: () => (
      <Shots shots={build}>
        <Caption size={92} style={{ textAlign: "left" }}>
          Y te deja todo <span style={{ color: lilac }}>para armarlo.</span>
        </Caption>
      </Shots>
    ),
  },
  {
    length: total(community),
    render: () => (
      <Shots shots={community}>
        <Caption size={92} style={{ textAlign: "left" }}>
          Y una <span style={{ color: lilac }}>comunidad.</span>
        </Caption>
        <Caption at={s(1)} size={46} style={{ textAlign: "left", marginTop: 26, fontWeight: 700 }}>
          Publica, explora y haz fork.
        </Caption>
      </Shots>
    ),
  },
  { length: s(6), render: () => <Extras /> },
  { length: phoneLength, render: () => <Phone /> },
  { length: s(5), render: () => <Outro /> },
];

export const DURATION = scenes.reduce((sum, scene) => sum + scene.length, 0);

export function Pitch() {
  let from = 0;
  return (
    <Backdrop>
      {scenes.map((scene, i) => {
        const start = from;
        from += scene.length;
        return (
          <Sequence key={i} from={start} durationInFrames={scene.length}>
            <Scene length={scene.length}>{scene.render()}</Scene>
          </Sequence>
        );
      })}
      {/* Music: drop a track at public/music.mp3 and add <Audio src={staticFile("music.mp3")} /> here. */}
    </Backdrop>
  );
}
