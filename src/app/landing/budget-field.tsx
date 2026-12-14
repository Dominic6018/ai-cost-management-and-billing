"use client";

import { useEffect, useRef, useState } from "react";

/*
 * The hero's picture: a field of points, one per request, rising with what
 * each one costs. Spend drifts in waves and spikes; the pointer adds its
 * own traffic. Switch the budget on and everything above the line is held
 * at it.
 *
 * Plain WebGL, one draw call, about 11,000 points: every point is placed
 * and coloured on the GPU, so the page's own thread does nothing per frame
 * beyond a few uniforms. It draws only while it's on screen and the tab is
 * visible, at no more than 1.5 device pixels per CSS pixel, and once (no
 * animation) for people who ask for reduced motion. Without WebGL the
 * section keeps its plain background.
 */

const COLUMNS = 150;
const ROWS = 72;

const VERTEX = `
attribute vec2 a_grid;
uniform float u_time;
uniform float u_cap;
uniform float u_aspect;
uniform float u_dpr;
uniform vec2 u_pointer;
uniform float u_press;
uniform float u_yaw;
uniform float u_shift;
varying vec3 v_color;
varying float v_alpha;

const float CAP = 0.5;

float spike(vec2 p, vec2 c, float k) {
  vec2 d = p - c;
  return exp(-dot(d, d) * k);
}

void main() {
  float x = a_grid.x;
  float z = a_grid.y;
  float t = u_time;

  // Spend: slow swells, a ripple, and a few bursts that wander.
  float h = 0.24
    + 0.13 * sin(x * 2.3 + t * 0.45) * cos(z * 3.1 - t * 0.3)
    + 0.05 * sin(x * 6.1 - z * 4.7 + t * 0.9);
  vec2 p = vec2(x, z);
  for (int i = 0; i < 3; i++) {
    float f = float(i);
    vec2 c = vec2(sin(t * 0.11 + f * 2.1) * 0.75,
                  0.5 + 0.32 * cos(t * 0.09 + f * 1.7));
    h += (0.46 + 0.14 * sin(t * 0.5 + f)) * spike(p, c, 14.0);
  }
  h += 0.55 * u_press * spike(p, u_pointer, 22.0);
  h = max(h, 0.0);

  float over = smoothstep(CAP, CAP + 0.1, h);
  float y = mix(h, min(h, CAP), u_cap);

  // World: wide and deep, centred on the origin.
  vec3 w = vec3(x * 2.4, y, 1.5 - z * 3.2);

  // A slight turn toward the pointer, then tip the far side up.
  float cy = cos(u_yaw), sy = sin(u_yaw);
  w = vec3(w.x * cy + w.z * sy, w.y, -w.x * sy + w.z * cy);
  float cp = cos(0.28), sp = sin(0.28);
  w = vec3(w.x, w.y * cp - w.z * sp, w.y * sp + w.z * cp);

  // The camera, back and a little above.
  w += vec3(0.0, -0.78, -3.0);
  float depth = -w.z;
  float focal = 2.6;
  gl_Position = vec4(
    w.x * focal / u_aspect + u_shift * depth, w.y * focal, 0.0, depth);
  gl_PointSize = clamp(8.5 * u_dpr / depth, 1.5, 9.0 * u_dpr);

  vec3 low = vec3(0.2, 0.38, 0.3);
  vec3 high = vec3(0.62, 0.93, 0.76);
  vec3 coral = vec3(1.0, 0.47, 0.28);
  vec3 signal = vec3(0.29, 1.0, 0.56);
  vec3 color = mix(low, high, clamp(h / CAP, 0.0, 1.0));
  color = mix(color, coral, over * (1.0 - u_cap));
  color = mix(color, signal, over * u_cap);
  v_color = color;

  // Fade into the distance and at the sides.
  float edge = 1.0 - smoothstep(0.72, 1.0, abs(x));
  v_alpha = (1.0 - smoothstep(0.55, 1.0, z) * 0.85) * edge
    * (0.55 + 0.45 * max(over, 1.0 - u_cap * 0.3));
}
`;

const FRAGMENT = `
precision mediump float;
varying vec3 v_color;
varying float v_alpha;

void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = dot(d, d);
  if (r > 0.25) discard;
  gl_FragColor = vec4(v_color, v_alpha * (1.0 - r * 3.2));
}
`;

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
}

export function BudgetField() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const capRef = useRef(0);
  const redrawRef = useRef<() => void>(() => {});
  const [budgetOn, setBudgetOn] = useState(false);

  useEffect(() => {
    capRef.current = budgetOn ? 1 : 0;
    redrawRef.current();
  }, [budgetOn]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = canvas?.closest("section");
    if (!canvas || !stage) return;
    const gl = canvas.getContext("webgl", {
      antialias: false,
      alpha: true,
      premultipliedAlpha: false,
      powerPreference: "low-power",
    });
    if (!gl) return;

    const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
    const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
    const program = gl.createProgram();
    if (!vertex || !fragment || !program) return;
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);

    const grid = new Float32Array(COLUMNS * ROWS * 2);
    for (let row = 0, i = 0; row < ROWS; row++) {
      for (let column = 0; column < COLUMNS; column++) {
        grid[i++] = (column / (COLUMNS - 1)) * 2 - 1;
        grid[i++] = row / (ROWS - 1);
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, grid, gl.STATIC_DRAW);
    const attribute = gl.getAttribLocation(program, "a_grid");
    gl.enableVertexAttribArray(attribute);
    gl.vertexAttribPointer(attribute, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.clearColor(0, 0, 0, 0);

    const uniform = (name: string) => gl.getUniformLocation(program, name);
    const u = {
      time: uniform("u_time"),
      cap: uniform("u_cap"),
      aspect: uniform("u_aspect"),
      dpr: uniform("u_dpr"),
      pointer: uniform("u_pointer"),
      press: uniform("u_press"),
      yaw: uniform("u_yaw"),
      shift: uniform("u_shift"),
    };

    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const state = {
      time: reduced ? 14 : 0,
      cap: capRef.current,
      press: 0,
      pressTarget: 0,
      pointer: [0, 0.5],
      yaw: 0,
      yawTarget: 0,
    };

    const resize = () => {
      const width = Math.max(1, Math.round(canvas.clientWidth * dpr));
      const height = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      gl.uniform1f(u.aspect, width / height);
      // On wide screens the field sits to the right, beside the words.
      gl.uniform1f(u.shift, width / height > 1.3 ? 0.32 : 0);
      gl.uniform1f(u.dpr, dpr);
    };

    const draw = () => {
      gl.uniform1f(u.time, state.time);
      gl.uniform1f(u.cap, state.cap);
      gl.uniform1f(u.press, state.press);
      gl.uniform2f(u.pointer, state.pointer[0], state.pointer[1]);
      gl.uniform1f(u.yaw, state.yaw);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.POINTS, 0, COLUMNS * ROWS);
    };

    let visible = false;
    let frame = 0;
    let last = 0;
    const loop = (now: number) => {
      frame = 0;
      // Cap the step, so coming back to the tab doesn't jump.
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
      last = now;
      state.time += dt;
      const ease = 1 - Math.exp(-dt * 3.2);
      state.cap += (capRef.current - state.cap) * ease;
      state.press += (state.pressTarget - state.press) * ease;
      state.yaw += (state.yawTarget - state.yaw) * ease;
      draw();
      schedule();
    };
    const schedule = () => {
      if (!frame && visible && !document.hidden && !reduced) {
        frame = requestAnimationFrame(loop);
      }
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      last = 0;
    };

    redrawRef.current = () => {
      if (reduced) {
        state.cap = capRef.current;
        draw();
      }
    };

    const resizer = new ResizeObserver(() => {
      resize();
      draw();
    });
    resizer.observe(canvas);
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) schedule();
      else stop();
    });
    observer.observe(canvas);
    const onVisibility = () => (document.hidden ? stop() : schedule());
    document.addEventListener("visibilitychange", onVisibility);

    // The pointer adds a burst of traffic where it rests.
    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const rect = canvas.getBoundingClientRect();
      const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      const y = (event.clientY - rect.top) / rect.height;
      state.pointer = [x * 1.1, Math.min(1, Math.max(0, (1 - y) * 1.6))];
      state.pressTarget = y > 0.35 ? 1 : 0.4;
      state.yawTarget = x * 0.1;
    };
    const onLeave = () => {
      state.pressTarget = 0;
      state.yawTarget = 0;
    };
    if (!reduced) {
      stage.addEventListener("pointermove", onMove, { passive: true });
      stage.addEventListener("pointerleave", onLeave);
    }
    const onLost = (event: Event) => {
      event.preventDefault();
      stop();
      visible = false;
    };
    canvas.addEventListener("webglcontextlost", onLost);

    canvas.dataset.ready = "true";

    return () => {
      stop();
      resizer.disconnect();
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      stage.removeEventListener("pointermove", onMove);
      stage.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("webglcontextlost", onLost);
      redrawRef.current = () => {};
    };
  }, []);

  return (
    <>
      <canvas ref={canvasRef} className="lp-field" aria-hidden="true" />
      <div className="lp-field-control">
        <button
          type="button"
          className="lp-switch"
          aria-pressed={budgetOn}
          onClick={() => setBudgetOn((on) => !on)}
        >
          <span className="lp-switch-track" aria-hidden="true">
            <span className="lp-switch-thumb" />
          </span>
          <span>{budgetOn ? "Budget on" : "Turn on a budget"}</span>
        </button>
        <p className="lp-field-caption">
          {budgetOn ? (
            <>
              <i className="lp-key lp-key-held" /> Spend held at the line.
              Agents that check first stop before they go over.
            </>
          ) : (
            <>
              <i className="lp-key lp-key-over" /> Each point is a request,
              raised by what it cost. Coral is over budget.
            </>
          )}
        </p>
      </div>
    </>
  );
}
