import { Composition } from "remotion";
import { DURATION, FPS, Pitch } from "./Pitch";

export function Root() {
  return <Composition id="Pitch" component={Pitch} durationInFrames={DURATION} fps={FPS} width={1920} height={1080} />;
}
