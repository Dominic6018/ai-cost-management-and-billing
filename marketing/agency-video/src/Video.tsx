import {
  AbsoluteFill,
  Audio,
  interpolate,
  staticFile,
  useCurrentFrame,
} from "remotion";
import { Captions } from "./Captions";
import { Atmosphere } from "./fx/Atmosphere";
import { Agency } from "./scenes/Agency";
import { Close } from "./scenes/Close";
import { Growth } from "./scenes/Growth";
import { Ledger } from "./scenes/Ledger";
import { Profit } from "./scenes/Profit";
import { Protect } from "./scenes/Protect";
import { Reveal } from "./scenes/Reveal";
import { Runaway } from "./scenes/Runaway";
import { C } from "./theme";
import { CaptionsOn } from "./ui/kit";

/**
 * The whole film on one timeline. One world runs under every scene, the
 * budget field, so the story never cuts to black: it is quiet behind the
 * product screens and comes forward for the problem, the reveal and the end.
 */
export function AgencyVideo({ captions = false }: { captions?: boolean }) {
  const frame = useCurrentFrame();
  const fieldOpacity = interpolate(
    frame,
    [0, 60, 1000, 1650, 1950, 2050, 5000, 5200, 5400],
    [0, 0.9, 0.7, 1, 0.8, 0.35, 0.35, 0.95, 0.95],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );
  return (
    <CaptionsOn.Provider value={captions}>
      <AbsoluteFill style={{ background: C.bg }}>
        <Atmosphere fieldOpacity={fieldOpacity} />
        <Agency />
        <Runaway />
        <Reveal />
        <Profit />
        <Protect />
        <Ledger />
        <Growth />
        <Close />
        {captions && <Captions />}
        <Audio src={staticFile("audio/score.wav")} />
      </AbsoluteFill>
    </CaptionsOn.Provider>
  );
}
