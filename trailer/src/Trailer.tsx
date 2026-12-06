import { Audio } from "@remotion/media";
import {
  AbsoluteFill,
  Sequence,
  Series,
  interpolate,
  staticFile,
  useVideoConfig,
} from "remotion";
import { Backdrop } from "./components/Backdrop";
import { Captions } from "./components/Captions";
import { CheckIn } from "./scenes/CheckIn";
import { Console } from "./scenes/Console";
import { Feedback } from "./scenes/Feedback";
import { Home } from "./scenes/Home";
import { Intro } from "./scenes/Intro";
import { Leave } from "./scenes/Leave";
import { Member } from "./scenes/Member";
import { OneToOne } from "./scenes/OneToOne";
import { Outro } from "./scenes/Outro";
import { Teaser } from "./scenes/Teaser";
import { Vote } from "./scenes/Vote";
import { LEAD, SCENES, sceneOf, type SceneId } from "./timeline";

const props = (id: SceneId) => {
  const scene = sceneOf(id);
  return { frames: scene.frames, cues: scene.cues };
};

export const Trailer: React.FC = () => {
  const { fps, durationInFrames } = useVideoConfig();

  return (
    <AbsoluteFill>
      <Backdrop />
      <Series>
        <Series.Sequence
          name="01 開場"
          durationInFrames={sceneOf("intro").frames}
          premountFor={fps}
        >
          <Intro {...props("intro")} />
        </Series.Sequence>
        <Series.Sequence
          name="02 首頁入口"
          durationInFrames={sceneOf("home").frames}
          premountFor={fps}
        >
          <Home {...props("home")} />
        </Series.Sequence>
        <Series.Sequence
          name="03 簽到與座位"
          durationInFrames={sceneOf("checkin").frames}
          premountFor={fps}
        >
          <CheckIn {...props("checkin")} />
        </Series.Sequence>
        <Series.Sequence
          name="04 請假代理"
          durationInFrames={sceneOf("leave").frames}
          premountFor={fps}
        >
          <Leave {...props("leave")} />
        </Series.Sequence>
        <Series.Sequence
          name="05 投票抽獎"
          durationInFrames={sceneOf("vote").frames}
          premountFor={fps}
        >
          <Vote {...props("vote")} />
        </Series.Sequence>
        <Series.Sequence
          name="06 會員區"
          durationInFrames={sceneOf("member").frames}
          premountFor={fps}
        >
          <Member {...props("member")} />
        </Series.Sequence>
        <Series.Sequence
          name="07 領導團隊中控"
          durationInFrames={sceneOf("console").frames}
          premountFor={fps}
        >
          <Console {...props("console")} />
        </Series.Sequence>
        <Series.Sequence
          name="08 預告轉場"
          durationInFrames={sceneOf("teaser").frames}
          premountFor={fps}
        >
          <Teaser {...props("teaser")} />
        </Series.Sequence>
        <Series.Sequence
          name="09 一對一模組"
          durationInFrames={sceneOf("one-to-one").frames}
          premountFor={fps}
        >
          <OneToOne {...props("one-to-one")} />
        </Series.Sequence>
        <Series.Sequence
          name="10 回饋模組"
          durationInFrames={sceneOf("feedback").frames}
          premountFor={fps}
        >
          <Feedback {...props("feedback")} />
        </Series.Sequence>
        <Series.Sequence
          name="11 結尾"
          durationInFrames={sceneOf("outro").frames}
          premountFor={fps}
        >
          <Outro {...props("outro")} />
        </Series.Sequence>
      </Series>
      <Captions />

      {SCENES.map((scene) => (
        <Sequence
          key={scene.id}
          name={`旁白 ${scene.id}`}
          from={scene.from + LEAD}
          layout="none"
        >
          <Audio src={staticFile(scene.audio)} />
        </Sequence>
      ))}
      {SCENES.slice(1).map((scene) => (
        <Sequence
          key={scene.id}
          name={`轉場音 ${scene.id}`}
          from={Math.max(0, scene.from - 6)}
          layout="none"
        >
          <Audio src={staticFile("sfx/whoosh.wav")} volume={0.22} />
        </Sequence>
      ))}
      <Audio
        name="背景音樂"
        src={staticFile("audio/bgm.wav")}
        volume={(f) =>
          interpolate(
            f,
            [0, fps, durationInFrames - 2 * fps, durationInFrames - 1],
            [0, 0.15, 0.15, 0],
            { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
          )
        }
      />
    </AbsoluteFill>
  );
};
