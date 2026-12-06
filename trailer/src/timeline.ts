import timeline from "./timeline.json";
import timing from "./timing.json";

export const FPS = timing.fps;
export const LEAD = timing.leadFrames;
export const TAIL = timing.tailFrames;

export type SceneId =
  | "intro"
  | "home"
  | "checkin"
  | "leave"
  | "vote"
  | "member"
  | "console"
  | "teaser"
  | "one-to-one"
  | "feedback"
  | "outro";

export type SceneTiming = {
  id: SceneId;
  audio: string;
  /** First frame of the scene in the full video. */
  from: number;
  frames: number;
  /** Frame (relative to the scene) at which each caption line starts. */
  cues: number[];
  captions: { text: string; from: number; to: number }[];
};

let cursor = 0;
export const SCENES: SceneTiming[] = timeline.scenes.map((scene) => {
  const frames = LEAD + Math.ceil(scene.duration * FPS) + TAIL;
  const from = cursor;
  cursor += frames;
  return {
    id: scene.id as SceneId,
    audio: scene.audio,
    from,
    frames,
    cues: scene.captions.map((c) => LEAD + Math.round(c.start * FPS)),
    captions: scene.captions.map((c) => ({
      text: c.text,
      from: from + LEAD + Math.round(c.start * FPS),
      to: from + LEAD + Math.round(c.end * FPS),
    })),
  };
});

export const TOTAL_FRAMES = cursor;

export const sceneOf = (id: SceneId) => {
  const scene = SCENES.find((s) => s.id === id);
  if (!scene) throw new Error(`Unknown scene ${id}`);
  return scene;
};

export type SceneProps = { frames: number; cues: number[] };
