declare module '@met4citizen/talkinghead' {
  export class TalkingHead {
    audioCtx?: AudioContext;
    mtAvatar?: Record<string, any>;
    isSpeaking?: boolean;
    constructor(node: HTMLElement, opt?: Record<string, any>);
    showAvatar(
      avatar: Record<string, any>,
      onprogress?: ((ev: ProgressEvent) => void) | null,
      onpreprocess?: ((gltf: any) => void) | null
    ): Promise<void>;
    setView(view: 'full' | 'mid' | 'upper' | 'head', opt?: Record<string, any> | null): void;
    setMood(mood: string): void;
    playGesture(name: string, dur?: number, mirror?: boolean, ms?: number): void;
    stopGesture(ms?: number): void;
    lookAtCamera(ms?: number): void;
    speakAudio(
      r: {
        audio: AudioBuffer;
        words?: string[];
        wtimes?: number[];
        wdurations?: number[];
        visemes?: string[];
        vtimes?: number[];
        vdurations?: number[];
      },
      opt?: Record<string, any> | null,
      onsubtitles?: ((text: string) => void) | null
    ): void;
    stopSpeaking(): void;
    start(): void;
    stop(): void;
    dispose(): void;
  }
}
