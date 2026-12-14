import { Composition, Still } from "remotion";
import script from "./data/script.json";
import { Thumbnail } from "./Thumbnail";
import { AgencyVideo } from "./Video";

export function Root() {
  return (
    <>
      <Composition
        id="AgencyVideo"
        component={AgencyVideo}
        durationInFrames={script.durationInFrames}
        fps={script.fps}
        width={1920}
        height={1080}
        defaultProps={{ captions: false }}
      />
      <Composition
        id="AgencyVideoCaptioned"
        component={AgencyVideo}
        durationInFrames={script.durationInFrames}
        fps={script.fps}
        width={1920}
        height={1080}
        defaultProps={{ captions: true }}
      />
      <Still id="Thumbnail" component={Thumbnail} width={1920} height={1080} />
    </>
  );
}
