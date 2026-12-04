"use client";

import { useEffect, useRef } from "react";
import { loadPrefs } from "@/lib/store";

/**
 * Subtle intelligence environment: a slow matrix veil, a fine digital grid and
 * a few drifting nodes. Capped at ~15fps, paused when hidden, disabled for
 * reduced-motion users. It must never compete with reading.
 */
export function AmbientBackground() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefs = loadPrefs();
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    let enabled = !prefs.reduceMotion && !media.matches;
    let raf = 0;
    let last = 0;
    let width = 0;
    let height = 0;
    let columns = 0;
    let drops: number[] = [];
    let speeds: number[] = [];
    const glyphs = "01アカサタナハマヤラワｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿ<>/\\[]{}=+*#";
    const fontSize = 13;
    const nodes: Array<{ x: number; y: number; vx: number; vy: number; r: number }> = [];

    function resize() {
      if (!canvas || !ctx) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      columns = Math.floor(width / 26);
      drops = Array.from({ length: columns }, () => Math.random() * height);
      speeds = Array.from({ length: columns }, () => 0.35 + Math.random() * 0.9);
      nodes.length = 0;
      const count = Math.min(22, Math.max(8, Math.floor(width / 90)));
      for (let i = 0; i < count; i++) {
        nodes.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.08,
          vy: (Math.random() - 0.5) * 0.08,
          r: 0.7 + Math.random() * 1.4,
        });
      }
    }

    function draw(now: number) {
      if (!enabled || !ctx) return;
      raf = requestAnimationFrame(draw);
      if (now - last < 66) return;
      last = now;
      ctx.clearRect(0, 0, width, height);

      // matrix veil
      ctx.font = `${fontSize}px ui-monospace, monospace`;
      for (let i = 0; i < columns; i++) {
        const x = i * 26 + 8;
        const y = drops[i];
        const char = glyphs[Math.floor(Math.random() * glyphs.length)];
        ctx.fillStyle = Math.random() > 0.94 ? "rgba(134,239,172,0.20)" : "rgba(74,222,128,0.085)";
        ctx.fillText(char, x, y);
        drops[i] = y > height + 40 ? -20 : y + speeds[i] * 7;
      }

      // drifting nodes + sparse connections
      for (const node of nodes) {
        node.x += node.vx;
        node.y += node.vy;
        if (node.x < 0 || node.x > width) node.vx *= -1;
        if (node.y < 0 || node.y > height) node.vy *= -1;
      }
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i];
          const b = nodes[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const d = Math.hypot(dx, dy);
          if (d < 180) {
            ctx.strokeStyle = `rgba(74,222,128,${(1 - d / 180) * 0.055})`;
            ctx.lineWidth = 0.6;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }
      for (const node of nodes) {
        ctx.fillStyle = "rgba(134,239,172,0.16)";
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function start() {
      cancelAnimationFrame(raf);
      if (enabled) raf = requestAnimationFrame(draw);
    }

    function onVisibility() {
      if (document.hidden) cancelAnimationFrame(raf);
      else start();
    }

    function onMotionChange() {
      enabled = !loadPrefs().reduceMotion && !media.matches;
      start();
    }

    resize();
    start();
    window.addEventListener("resize", resize, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    media.addEventListener?.("change", onMotionChange);
    window.addEventListener("veylsint:prefs", onMotionChange as EventListener);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
      media.removeEventListener?.("change", onMotionChange);
      window.removeEventListener("veylsint:prefs", onMotionChange as EventListener);
    };
  }, []);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="absolute inset-0 grid-veil opacity-70" />
      <canvas ref={canvasRef} className="absolute inset-0 opacity-60" />
      <div className="scanline absolute inset-x-0 top-0 animate-scan opacity-40" />
      <div className="absolute -left-40 top-[-180px] h-[520px] w-[520px] rounded-full bg-[radial-gradient(circle,rgba(74,222,128,0.10),transparent_62%)] blur-2xl" />
      <div className="absolute -right-40 top-[20%] h-[460px] w-[460px] rounded-full bg-[radial-gradient(circle,rgba(56,189,248,0.05),transparent_65%)] blur-2xl" />
      <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-[#020303] to-transparent" />
    </div>
  );
}
