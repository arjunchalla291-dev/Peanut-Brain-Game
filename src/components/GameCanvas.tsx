import { useEffect, useRef, type RefObject } from "react";
import { GameEngine } from "@/game/engine";
import type { EngineEvent } from "@/game/types";

interface Props {
  engineRef: RefObject<GameEngine | null>;
  onEvent: (e: EngineEvent) => void;
}

export default function GameCanvas({ engineRef, onEvent }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cbRef = useRef(onEvent);
  cbRef.current = onEvent;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new GameEngine(canvas, (e) => cbRef.current(e));
    engineRef.current = engine;
    // debug/testing hook
    (window as unknown as { __ldEngine?: GameEngine }).__ldEngine = engine;
    engine.toAttract();
    return () => {
      engine.destroy();
      engineRef.current = null;
      (window as unknown as { __ldEngine?: GameEngine }).__ldEngine = undefined;
    };
  }, [engineRef]);

  return (
    <div className="absolute inset-0 overflow-hidden">
      <canvas ref={canvasRef} className="absolute inset-0 block h-full w-full" />
    </div>
  );
}
