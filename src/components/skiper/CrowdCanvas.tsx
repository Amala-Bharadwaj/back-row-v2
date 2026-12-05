/**
 * Adapted from Skiper UI, skiper39 "Crowd canvas" (https://skiper-ui.com/v1/skiper39),
 * itself inspired by https://codepen.io/zadvorsky/pen/xxwbBQV. Illustrations from Open Peeps
 * by Pablo Stanley (CC0). Free Skiper UI components require attribution to Skiper UI.
 */
import { gsap } from "gsap";
import { useEffect, useRef } from "react";

interface CrowdCanvasProps {
  src: string;
  rows?: number;
  cols?: number;
  fill: string;
  rim: string;
  className?: string;
}

interface Peep {
  rect: [number, number, number, number];
  x: number;
  y: number;
  anchorY: number;
  scaleX: number;
  walk: gsap.core.Timeline | null;
}

const randomRange = (min: number, max: number) => min + Math.random() * (max - min);

export function CrowdCanvas({ src, rows = 15, cols = 7, fill, rim, className = "" }: CrowdCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const img = new Image();
    const stage = { width: 0, height: 0 };
    const all: Peep[] = [];
    const available: Peep[] = [];
    const crowd: Peep[] = [];
    const layer = document.createElement("canvas");
    const layerCtx = layer.getContext("2d")!;
    let running = false;

    const reset = (peep: Peep) => {
      const direction = Math.random() > 0.5 ? 1 : -1;
      const offsetY = 100 - 250 * gsap.parseEase("power2.in")(Math.random());
      const startY = stage.height - peep.rect[3] + offsetY * (stage.height / 420);
      const startX = direction === 1 ? -peep.rect[2] : stage.width + peep.rect[2];
      const endX = direction === 1 ? stage.width : 0;
      Object.assign(peep, { x: startX, y: startY, anchorY: startY, scaleX: direction });
      return { startY, endX };
    };

    const walk = (peep: Peep, startY: number, endX: number) => {
      const timeline = gsap.timeline({ paused: still });
      timeline.timeScale(randomRange(0.35, 0.8));
      timeline.to(peep, { duration: 10, x: endX, ease: "none" }, 0);
      timeline.to(peep, { duration: 0.25, repeat: 40, yoyo: true, y: startY - 6 }, 0);
      return timeline;
    };

    const add = (): Peep => {
      const peep = available.splice((Math.random() * available.length) | 0, 1)[0];
      const { startY, endX } = reset(peep);
      peep.walk = walk(peep, startY, endX).eventCallback("onComplete", () => {
        crowd.splice(crowd.indexOf(peep), 1);
        available.push(peep);
        add();
      });
      crowd.push(peep);
      crowd.sort((a, b) => a.anchorY - b.anchorY);
      return peep;
    };

    const render = () => {
      const ratio = window.devicePixelRatio;
      layerCtx.clearRect(0, 0, layer.width, layer.height);
      layerCtx.save();
      layerCtx.scale(ratio, ratio);
      for (const peep of crowd) {
        layerCtx.save();
        layerCtx.translate(peep.x, peep.y);
        layerCtx.scale(peep.scaleX, 1);
        layerCtx.drawImage(img, ...peep.rect, 0, 0, peep.rect[2], peep.rect[3]);
        layerCtx.restore();
      }
      layerCtx.restore();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const [color, offset] of [
        [rim, -2 * ratio],
        [fill, 0],
      ] as const) {
        layerCtx.globalCompositeOperation = "source-in";
        layerCtx.fillStyle = color;
        layerCtx.fillRect(0, 0, layer.width, layer.height);
        layerCtx.globalCompositeOperation = "source-over";
        ctx.drawImage(layer, 0, offset);
      }
    };

    const resize = () => {
      stage.width = canvas.clientWidth;
      stage.height = canvas.clientHeight;
      canvas.width = layer.width = stage.width * window.devicePixelRatio;
      canvas.height = layer.height = stage.height * window.devicePixelRatio;
      for (const peep of crowd) peep.walk?.kill();
      crowd.length = 0;
      available.length = 0;
      available.push(...all);
      while (available.length) add().walk!.progress(Math.random());
      render();
    };

    const setRunning = (on: boolean) => {
      if (still || on === running) return;
      running = on;
      for (const peep of crowd) peep.walk?.paused(!on);
      if (on) gsap.ticker.add(render);
      else gsap.ticker.remove(render);
    };

    const visibility = new IntersectionObserver(([entry]) => setRunning(entry.isIntersecting && !document.hidden));
    const onVisibility = () => setRunning(!document.hidden);

    img.onload = () => {
      const width = img.naturalWidth / rows;
      const height = img.naturalHeight / cols;
      for (let i = 0; i < rows * cols; i++) {
        all.push({ rect: [(i % rows) * width, ((i / rows) | 0) * height, width, height], x: 0, y: 0, anchorY: 0, scaleX: 1, walk: null });
      }
      resize();
      visibility.observe(canvas);
    };
    img.src = src;

    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
      visibility.disconnect();
      gsap.ticker.remove(render);
      for (const peep of crowd) peep.walk?.kill();
    };
  }, [src, rows, cols, fill, rim]);

  return <canvas ref={canvasRef} className={className} aria-hidden="true" />;
}
