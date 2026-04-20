"use client";

import { Suspense, useState, useEffect, useRef, useMemo } from "react";
import { useSearchParams } from "next/navigation";

// ── Types ──────────────────────────────────────────────────────────────────
interface DrawConfig {
  names: string[];
  drawAt: string;
  seed: number;
  prize: number;
}

type TicketState = "hidden" | "revealing" | "revealed";

interface TicketData {
  position: number;
  state: TicketState;
}

// ── Seeded PRNG (mulberry32) ───────────────────────────────────────────────
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffle<T>(arr: T[], seed: number): T[] {
  const rand = mulberry32(seed);
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ── Draw Logic ─────────────────────────────────────────────────────────────
function buildDraw(config: DrawConfig) {
  const total = config.names.length * 5;
  const positions = Array.from({ length: total }, (_, i) => i + 1);
  const shuffled = seededShuffle(positions, config.seed);
  const assignments = new Map<string, number[]>();
  const positionToName = new Map<number, string>();
  config.names.forEach((name, i) => {
    const mine = shuffled.slice(i * 5, (i + 1) * 5);
    // Randomise reveal order — but always put #1 last if this person holds it
    const hasWinner = mine.includes(1);
    const rest = mine.filter((p) => p !== 1);
    const restShuffled = seededShuffle(rest, config.seed + i + 1);
    const ordered = hasWinner ? [...restShuffled, 1] : restShuffled;
    assignments.set(name.toLowerCase(), ordered);
    ordered.forEach((p) => positionToName.set(p, name));
  });
  return { assignments, positionToName, total };
}

// ── Helpers ────────────────────────────────────────────────────────────────
function formatUKTime(iso: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    weekday: "long", day: "numeric", month: "long", year: "numeric",
    hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(new Date(iso));
}

function ordinal(n: number) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

// Position → % along the track (position=total → 0%, position=1 → 100%)
function posToPercent(position: number, total: number): number {
  return ((total - position) / (total - 1)) * 100;
}

// Colour of a marker: red (far from #1) → green (close to #1)
function markerColor(position: number, total: number): string {
  if (position === 1) return "#ffd700";
  const pct = posToPercent(position, total);
  if (pct < 20) return "#ef4444";  // red   — high position, far from win
  if (pct < 40) return "#f97316";  // orange
  if (pct < 60) return "#eab308";  // amber
  if (pct < 80) return "#84cc16";  // lime
  return "#22c55e";                 // green — close to #1
}

// ── Shared styles ──────────────────────────────────────────────────────────
const BG: React.CSSProperties = {
  background: "linear-gradient(135deg,#0f0c29,#302b63,#24243e)",
  backgroundSize: "300% 300%",
  animation: "bgShift 10s ease infinite",
  minHeight: "100vh",
};

const ANIM = `
  @keyframes bgShift {
    0%   { background-position: 0% 50%; }
    50%  { background-position: 100% 50%; }
    100% { background-position: 0% 50%; }
  }
  @keyframes flipIn {
    from { transform: rotateY(90deg) scale(0.8); opacity: 0; }
    to   { transform: rotateY(0deg)  scale(1);   opacity: 1; }
  }
  @keyframes slideUp {
    from { transform: translateY(20px); opacity: 0; }
    to   { transform: translateY(0);    opacity: 1; }
  }
  @keyframes bob {
    0%, 100% { transform: scale(1) translateY(0); }
    50%       { transform: scale(1.04) translateY(-4px); }
  }
  @keyframes rowIn {
    from { transform: translateX(-20px); opacity: 0; }
    to   { transform: translateX(0);     opacity: 1; }
  }
  @keyframes markerPop {
    0%   { transform: translate(-50%, -50%) scale(0); opacity: 0; }
    70%  { transform: translate(-50%, -50%) scale(1.3); }
    100% { transform: translate(-50%, -50%) scale(1); opacity: 1; }
  }
  @keyframes labelPop {
    from { opacity: 0; transform: translateY(4px); }
    to   { opacity: 1; transform: translateY(0); }
  }
`;

// ── AnimatedMarker ─────────────────────────────────────────────────────────
// Slides from the 50-end (0%) to its target position using easeOutExpo.
// Mounts fresh each time a ticket is revealed (keyed by position).
function AnimatedMarker({ position, total }: { position: number; total: number }) {
  const targetPct = posToPercent(position, total);
  const [pct, setPct] = useState(0);
  const [settled, setSettled] = useState(false);
  const rafRef = useRef<number>(0);
  const color = markerColor(position, total);
  const isWinner = position === 1;

  useEffect(() => {
    const startTime = performance.now();
    // Tickets closer to #1 take longer — more suspense building up
    const duration = 1800 + (1 - targetPct / 100) * 1400;

    const tick = (now: number) => {
      const t = Math.min((now - startTime) / duration, 1);
      // easeOutExpo: blazing start, exponential deceleration near target
      const eased = t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
      setPct(eased * targetPct);
      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        setSettled(true);
      }
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, []); // runs once on mount

  return (
    <div
      style={{
        position: "absolute",
        left: `${pct}%`,
        top: "50%",
        transform: "translate(-50%, -50%)",
        zIndex: 10,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        pointerEvents: "none",
      }}
    >
      {/* Dot */}
      <div
        style={{
          width: isWinner ? 40 : 32,
          height: isWinner ? 40 : 32,
          borderRadius: "50%",
          background: color,
          border: `3px solid ${isWinner ? "#fff" : "rgba(255,255,255,0.8)"}`,
          boxShadow: isWinner
            ? "0 0 28px 10px rgba(255,215,0,0.7)"
            : `0 0 12px 4px ${color}99`,
          flexShrink: 0,
          animation: settled ? "markerPop 0.4s ease-out" : "none",
        }}
      />
      {/* Position label — only shown once settled */}
      {settled && (
        <div
          style={{
            position: "absolute",
            top: "calc(100% + 12px)",
            left: "50%",
            transform: "translateX(-50%)",
            fontSize: 13,
            fontWeight: 800,
            color: isWinner ? "#ffd700" : "white",
            whiteSpace: "nowrap",
            textShadow: "0 1px 4px rgba(0,0,0,0.9)",
            animation: "labelPop 0.3s ease-out",
          }}
        >
          {isWinner ? "🏆 1st" : ordinal(position)}
        </div>
      )}
    </div>
  );
}

// ── PositionTrack ──────────────────────────────────────────────────────────
function PositionTrack({ tickets, total }: {
  tickets: TicketData[]; // pass ALL tickets; component filters to revealed only
  total: number;
}) {
  const revealed = tickets.filter((t) => t.state === "revealed");

  return (
    <div style={{ width: "100%", padding: "0 16px" }}>
      {/* End labels */}
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10, padding: "0 4px" }}>
        <span style={{ fontSize: 13, fontWeight: 800, color: "#ef4444" }}>{ordinal(total)}</span>
        <span style={{ fontSize: 13, fontWeight: 800, color: "#22c55e" }}>1st 🏆</span>
      </div>

      {/* Track bar */}
      <div
        style={{
          position: "relative",
          height: 32,
          borderRadius: 99,
          background: "linear-gradient(to right, #ef4444, #f97316, #eab308, #22c55e)",
          boxShadow: "0 4px 24px rgba(0,0,0,0.5)",
          marginBottom: 64,
        }}
      >
        {revealed.map((t) => (
          <AnimatedMarker key={t.position} position={t.position} total={total} />
        ))}
      </div>
    </div>
  );
}

// ── NoConfigScreen ─────────────────────────────────────────────────────────
function NoConfigScreen() {
  return (
    <main className="min-h-screen flex items-center justify-center p-6" style={BG}>
      <style>{ANIM}</style>
      <div className="bg-white/10 backdrop-blur rounded-3xl p-10 text-center max-w-sm border border-white/20">
        <div className="text-5xl mb-3">🐱💰</div>
        <h1 className="text-2xl font-black text-white mb-2">No draw configured</h1>
        <p className="text-white/50 text-sm">Ask the organiser to share the draw link with you.</p>
      </div>
    </main>
  );
}

// ── CountdownScreen ────────────────────────────────────────────────────────
function CountdownScreen({ config }: { config: DrawConfig }) {
  const [diff, setDiff] = useState(0);

  useEffect(() => {
    const target = new Date(config.drawAt).getTime();
    const tick = () => setDiff(Math.max(0, target - Date.now()));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [config.drawAt]);

  const secs = Math.floor(diff / 1000);
  const d = Math.floor(secs / 86400);
  const h = Math.floor((secs % 86400) / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;

  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-6 gap-8" style={BG}>
      <style>{ANIM}</style>
      <div className="text-center">
        <div className="text-5xl mb-3">🐱💰</div>
        <p className="text-purple-300 font-bold text-xs uppercase tracking-widest mb-1">Kitty Draw</p>
        <h1 className="text-4xl font-black text-white mb-2">Prize Draw</h1>
        <p className="text-white/50 text-sm">Opens at</p>
        <p className="text-white font-bold text-lg mt-1">{formatUKTime(config.drawAt)}</p>
        {config.prize > 0 && (
          <p className="text-yellow-300 font-black text-2xl mt-2">
            💰 £{config.prize.toLocaleString("en-GB", { minimumFractionDigits: 2 })}
          </p>
        )}
      </div>
      <div className="bg-white/10 backdrop-blur rounded-3xl p-8 w-full max-w-sm border border-white/20">
        <p className="text-center text-white/40 text-xs uppercase tracking-widest mb-5">Time until draw</p>
        <div className="grid grid-cols-4 gap-3 text-center mb-6">
          {[{ v: d, l: "Days" }, { v: h, l: "Hrs" }, { v: m, l: "Mins" }, { v: s, l: "Secs" }].map(({ v, l }) => (
            <div key={l} className="bg-white/10 rounded-2xl p-3">
              <p className="text-3xl font-black text-white">{String(v).padStart(2, "0")}</p>
              <p className="text-xs text-white/40 mt-1">{l}</p>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 justify-center">
          {config.names.map((n) => (
            <span key={n} className="bg-purple-800/60 text-purple-200 text-xs font-bold px-3 py-1 rounded-full">{n}</span>
          ))}
        </div>
      </div>
    </main>
  );
}

// ── NameScreen ─────────────────────────────────────────────────────────────
function NameScreen({ config, onName }: { config: DrawConfig; onName: (name: string) => void }) {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-6" style={BG}>
      <style>{ANIM}</style>
      <div className="w-full max-w-sm text-center">
        <div className="text-5xl mb-3">🐱💰</div>
        <p className="text-purple-300 font-bold text-xs uppercase tracking-widest mb-1">Kitty Draw</p>
        <h1 className="text-3xl font-black text-white mb-2">Enter the Draw</h1>
        {config.prize > 0 && (
          <p className="text-yellow-300 font-black text-xl mb-6">
            💰 £{config.prize.toLocaleString("en-GB", { minimumFractionDigits: 2 })} up for grabs
          </p>
        )}
        <div className="bg-white/10 backdrop-blur rounded-3xl p-6 border border-white/20">
          <p className="text-white/60 text-sm mb-4">Who are you?</p>
          <div className="flex flex-col gap-3">
            {config.names.map((name) => (
              <button
                key={name}
                onClick={() => onName(name)}
                className="w-full py-3 rounded-xl text-white font-black text-lg transition-transform hover:scale-105 active:scale-95"
                style={{ background: "linear-gradient(135deg,#7c3aed,#db2777)" }}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
        <p className="text-white/30 text-xs mt-4">
          {config.names.length} participants · {config.names.length * 5} tickets total
        </p>
      </div>
    </main>
  );
}

// ── FinalCountdown ─────────────────────────────────────────────────────────
function FinalCountdown({ positionToName, prize }: {
  positionToName: Map<number, string>;
  prize: number;
}) {
  const sequence = [5, 4, 3, 2, 1];
  const delays   = [900, 1900, 2900, 3900, 5600];

  const [revealed, setRevealed] = useState<Set<number>>(new Set());
  const [showPrize, setShowPrize] = useState(false);
  const confettiFired = useRef(false);

  useEffect(() => {
    const timers = delays.map((delay, i) =>
      setTimeout(() => {
        setRevealed((prev) => new Set([...prev, sequence[i]]));
        if (i === sequence.length - 1) setTimeout(() => setShowPrize(true), 600);
      }, delay)
    );
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (revealed.has(1) && !confettiFired.current) {
      confettiFired.current = true;
      import("canvas-confetti").then((mod) => {
        const confetti = mod.default;
        const end = Date.now() + 4500;
        const frame = () => {
          confetti({ particleCount: 8, angle: 60,  spread: 70, origin: { x: 0 }, colors: ["#22c55e", "#84cc16", "#ffd700"] });
          confetti({ particleCount: 8, angle: 120, spread: 70, origin: { x: 1 }, colors: ["#22c55e", "#84cc16", "#ffd700"] });
          if (Date.now() < end) requestAnimationFrame(frame);
        };
        frame();
      });
    }
  }, [revealed]);

  const winner = positionToName.get(1);

  return (
    <div className="w-full max-w-sm mx-auto">
      <div className="text-center mb-5">
        <p className="text-green-400 font-bold text-xs uppercase tracking-widest mb-1">Final Countdown</p>
        <h2 className="text-2xl font-black text-white">The Last 5 Tickets</h2>
        <p className="text-white/40 text-sm mt-1">Closest to #1...</p>
      </div>

      <div className="flex flex-col gap-3">
        {sequence.map((pos) => {
          const isRevealed = revealed.has(pos);
          const name = positionToName.get(pos);
          const isWinner = pos === 1;
          const color = isWinner ? "#22c55e" : markerColor(pos, Math.max(...Array.from(positionToName.keys())));

          return (
            <div
              key={pos}
              className="rounded-2xl p-4 flex items-center gap-4"
              style={{
                background: isRevealed
                  ? isWinner
                    ? "rgba(34,197,94,0.15)"
                    : "rgba(255,255,255,0.08)"
                  : "rgba(255,255,255,0.03)",
                border: isRevealed
                  ? isWinner ? "2px solid rgba(34,197,94,0.5)" : "2px solid rgba(255,255,255,0.12)"
                  : "2px solid rgba(255,255,255,0.05)",
                opacity: isRevealed ? 1 : 0.3,
                animation: isRevealed ? "rowIn 0.45s ease-out" : "none",
                boxShadow: isWinner && isRevealed ? "0 0 20px 4px rgba(34,197,94,0.25)" : "none",
              }}
            >
              <div
                className="w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 font-black text-sm"
                style={{
                  background: isRevealed ? `${color}33` : "rgba(255,255,255,0.05)",
                  border: isRevealed ? `2px solid ${color}66` : "2px solid rgba(255,255,255,0.08)",
                  color: isRevealed ? color : "rgba(255,255,255,0.2)",
                }}
              >
                {isRevealed ? (isWinner ? "🏆" : ordinal(pos)) : "?"}
              </div>
              <div className="flex-1">
                <p
                  className="font-black text-lg leading-tight"
                  style={{ color: isWinner && isRevealed ? "#22c55e" : isRevealed ? "white" : "rgba(255,255,255,0.2)" }}
                >
                  {isRevealed ? name : "———"}
                </p>
                {isWinner && isRevealed && (
                  <p style={{ color: "#22c55e" }} className="font-bold text-xs mt-0.5">🎉 WINNER!</p>
                )}
              </div>
              {!isRevealed && (
                <div className="text-white/20 text-xs font-bold">pending...</div>
              )}
            </div>
          );
        })}
      </div>

      {showPrize && prize > 0 && (
        <div
          className="mt-5 rounded-2xl p-5 text-center"
          style={{
            background: "rgba(34,197,94,0.1)",
            border: "2px solid rgba(34,197,94,0.3)",
            animation: "slideUp 0.5s ease-out",
          }}
        >
          <p className="text-green-400/60 text-xs uppercase tracking-widest mb-1">Prize</p>
          <p className="text-green-400 font-black text-3xl">
            💰 £{prize.toLocaleString("en-GB", { minimumFractionDigits: 2 })}
          </p>
          <p className="text-green-400/50 text-sm mt-1">goes to {winner}!</p>
        </div>
      )}
    </div>
  );
}

// ── DrawScreen ─────────────────────────────────────────────────────────────
function DrawScreen({ config, playerName }: { config: DrawConfig; playerName: string }) {
  const { assignments, positionToName, total } = useMemo(() => buildDraw(config), [config]);
  const myPositions = assignments.get(playerName.toLowerCase()) ?? [];

  const [tickets, setTickets] = useState<TicketData[]>(() =>
    myPositions.map((pos) => ({ position: pos, state: "hidden" as TicketState }))
  );
  const [phase, setPhase] = useState<"playing" | "won" | "eliminated">("playing");
  const confettiFired = useRef(false);

  const nextIndex = tickets.findIndex((t) => t.state === "hidden");
  const isRevealing = tickets.some((t) => t.state === "revealing");
  const revealedCount = tickets.filter((t) => t.state === "revealed").length;

  const revealNext = () => {
    if (nextIndex === -1 || isRevealing) return;
    const idx = nextIndex;

    setTickets((prev) =>
      prev.map((t, i) => (i === idx ? { ...t, state: "revealing" } : t))
    );

    // Delay matches the AnimatedMarker animation duration (max ~3.2s) + a little buffer
    const pos = myPositions[idx];
    const targetPct = posToPercent(pos, total);
    const animDuration = 1800 + (1 - targetPct / 100) * 1400 + 600;

    setTimeout(() => {
      setTickets((prev) =>
        prev.map((t, i) => (i === idx ? { ...t, state: "revealed" } : t))
      );

      if (pos === 1) {
        setTimeout(() => setPhase("won"), 700);
      } else if (idx === myPositions.length - 1) {
        setTimeout(() => setPhase("eliminated"), 900);
      }
    }, animDuration);
  };

  // Win confetti
  useEffect(() => {
    if (phase === "won" && !confettiFired.current) {
      confettiFired.current = true;
      import("canvas-confetti").then((mod) => {
        const confetti = mod.default;
        const end = Date.now() + 6000;
        const frame = () => {
          confetti({ particleCount: 14, angle: 60,  spread: 80, origin: { x: 0 }, colors: ["#ffd700", "#22c55e", "#fff"] });
          confetti({ particleCount: 14, angle: 120, spread: 80, origin: { x: 1 }, colors: ["#ffd700", "#22c55e", "#fff"] });
          if (Date.now() < end) requestAnimationFrame(frame);
        };
        frame();
      });
    }
  }, [phase]);

  // ── Win screen ─────────────────────────────────────────────────────────
  if (phase === "won") {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center p-6 gap-8" style={BG}>
        <style>{ANIM}</style>
        <div
          className="rounded-3xl px-10 py-10 text-center max-w-sm w-full"
          style={{
            background: "linear-gradient(135deg,#ffd700,#f59e0b)",
            animation: "flipIn 0.6s ease-out",
            boxShadow: "0 0 70px 20px rgba(255,215,0,0.55)",
          }}
        >
          <div className="text-6xl mb-3">🏆</div>
          <p className="text-amber-800 font-bold text-xs uppercase tracking-widest mb-1">Kitty Draw</p>
          <h2 className="text-4xl font-black text-amber-900 mb-2">YOU WON!</h2>
          <p className="text-amber-800 font-bold text-2xl mb-4">{playerName}</p>
          {config.prize > 0 && (
            <div className="bg-amber-200/70 rounded-2xl px-6 py-3">
              <p className="text-amber-700 text-xs font-semibold uppercase tracking-wide mb-0.5">Your prize</p>
              <p className="text-3xl font-black text-amber-900">
                💰 £{config.prize.toLocaleString("en-GB", { minimumFractionDigits: 2 })}
              </p>
            </div>
          )}
        </div>
        <div className="w-full max-w-2xl">
          <p className="text-white/40 text-xs text-center mb-4 uppercase tracking-widest">Your tickets</p>
          <PositionTrack tickets={tickets} total={total} />
        </div>
      </main>
    );
  }

  // ── Playing / Eliminated screen ─────────────────────────────────────────
  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-6 gap-6" style={BG}>
      <style>{ANIM}</style>

      {/* Header */}
      <div className="text-center">
        <div className="text-3xl mb-2">🐱💰</div>
        <p className="text-purple-300 font-bold text-xs uppercase tracking-widest">Kitty Draw</p>
        <h1 className="text-3xl font-black text-white mt-1">
          {phase === "eliminated" ? `Unlucky, ${playerName}` : `Good luck, ${playerName}!`}
        </h1>
        {phase === "playing" && nextIndex === 0 && (
          <p className="text-white/50 text-sm mt-1">Tap below to reveal your first ticket</p>
        )}
        {phase === "playing" && nextIndex > 0 && !isRevealing && (
          <p className="text-white/50 text-sm mt-1">Ticket {nextIndex + 1} of 5 — keep going!</p>
        )}
        {isRevealing && (
          <p className="text-white/50 text-sm mt-1">Watch the track...</p>
        )}
        {phase === "eliminated" && (
          <p className="text-white/50 text-sm mt-1">None of your tickets hit #1 — see who won 👇</p>
        )}
      </div>

      {/* Tap button */}
      {phase === "playing" && nextIndex !== -1 && (
        <button
          onClick={!isRevealing ? revealNext : undefined}
          disabled={isRevealing}
          className="w-full max-w-xs py-5 rounded-2xl text-white font-black text-lg border-none"
          style={{
            background: isRevealing
              ? "rgba(255,255,255,0.08)"
              : "linear-gradient(135deg,#7c3aed,#db2777)",
            cursor: isRevealing ? "default" : "pointer",
            animation: !isRevealing ? "bob 1.6s ease-in-out infinite" : "none",
            boxShadow: !isRevealing ? "0 4px 24px rgba(124,58,237,0.5)" : "none",
          }}
        >
          {isRevealing
            ? "⏳ Revealing..."
            : `👆 Reveal ticket ${nextIndex + 1} of 5`}
        </button>
      )}

      {/* Position track */}
      <div className="w-full max-w-2xl">
        <PositionTrack tickets={tickets} total={total} />
      </div>

      {/* Dot progress */}
      {phase === "playing" && (
        <div className="flex gap-2">
          {tickets.map((t, i) => (
            <div
              key={i}
              className="w-2 h-2 rounded-full transition-all duration-300"
              style={{
                background:
                  t.state === "revealed"
                    ? markerColor(t.position, total)
                    : t.state === "revealing"
                    ? "#f97316"
                    : "rgba(255,255,255,0.15)",
              }}
            />
          ))}
        </div>
      )}

      {phase === "playing" && revealedCount > 0 && nextIndex !== -1 && (
        <p className="text-white/30 text-xs">
          {5 - revealedCount} ticket{5 - revealedCount !== 1 ? "s" : ""} remaining
        </p>
      )}

      {/* Final countdown */}
      {phase === "eliminated" && (
        <FinalCountdown positionToName={positionToName} prize={config.prize} />
      )}
    </main>
  );
}

// ── Router ─────────────────────────────────────────────────────────────────
function DrawPage() {
  const searchParams = useSearchParams();
  const c = searchParams.get("c");
  const [config, setConfig] = useState<DrawConfig | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [playerName, setPlayerName] = useState("");

  useEffect(() => {
    if (!c) return;
    try { setConfig(JSON.parse(atob(c)) as DrawConfig); } catch { /* bad param */ }
  }, [c]);

  useEffect(() => {
    if (!config) return;
    const check = () => setIsReady(Date.now() >= new Date(config.drawAt).getTime());
    check();
    const id = setInterval(check, 1000);
    return () => clearInterval(id);
  }, [config]);

  if (!c || !config) return <NoConfigScreen />;
  if (!isReady) return <CountdownScreen config={config} />;
  if (!playerName) return <NameScreen config={config} onName={setPlayerName} />;
  return <DrawScreen config={config} playerName={playerName} />;
}

export default function Home() {
  return (
    <Suspense>
      <DrawPage />
    </Suspense>
  );
}
