"use client";

export type ArcadeCoverGameId =
  | "chicken-jump"
  | "color-maze"
  | "neon-stack"
  | "cafe-merge"
  | "connect4"
  | "bolt"
  | "chess"
  | "imposter"
  | "draw"
  | "memory";

export function GameCoverArt({ gameId }: { gameId: ArcadeCoverGameId }) {
  switch (gameId) {
    case "chicken-jump":
      return (
        <svg viewBox="0 0 320 200" className="h-full w-full" aria-hidden="true">
          <defs>
            <linearGradient id="cj-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFB517" />
              <stop offset="100%" stopColor="#FFE169" />
            </linearGradient>
          </defs>
          <rect width="320" height="200" fill="url(#cj-sky)" />
          {/* Clouds */}
          <g fill="#FFF4AF" opacity="0.8">
            <circle cx="52" cy="54" r="18" />
            <circle cx="72" cy="48" r="22" />
            <circle cx="94" cy="55" r="16" />
            <circle cx="242" cy="42" r="16" />
            <circle cx="262" cy="36" r="20" />
            <circle cx="282" cy="44" r="15" />
          </g>
          {/* Fence */}
          <path
            d="M0 176 H320 M16 176 V152 L24 145 L32 152 V176 M48 176 V152 L56 145 L64 152 V176 M256 176 V152 L264 145 L272 152 V176 M288 176 V152 L296 145 L304 152 V176"
            stroke="#E5A21B"
            strokeWidth="2.5"
            fill="#FFF7C2"
          />
          <rect y="176" width="320" height="24" fill="#F4BA28" />
          {/* Glossy 3D platforms */}
          <g>
            <rect x="34" y="138" width="76" height="14" rx="7" fill="#D97706" />
            <rect x="34" y="134" width="76" height="14" rx="7" fill="#FFE659" stroke="#C47000" strokeWidth="2" />
            <rect x="196" y="76" width="76" height="14" rx="7" fill="#D97706" />
            <rect x="196" y="72" width="76" height="14" rx="7" fill="#FFE659" stroke="#C47000" strokeWidth="2" />
            <rect x="114" y="114" width="84" height="15" rx="7.5" fill="#D97706" />
            <rect x="114" y="110" width="84" height="15" rx="7.5" fill="#FFF176" stroke="#C47000" strokeWidth="2" />
          </g>
          {/* Hero Chicken */}
          <g transform="translate(156, 86)">
            <ellipse cx="-8" cy="24" rx="7" ry="4" fill="#FF8C1A" stroke="#3F2110" strokeWidth="2.2" />
            <ellipse cx="8" cy="24" rx="7" ry="4" fill="#FF8C1A" stroke="#3F2110" strokeWidth="2.2" />
            <path d="M-4 -30 C-8 -42, 4 -44, 8 -34 C12 -44, 24 -38, 17 -26 Z" fill="#E53935" stroke="#3F2110" strokeWidth="2.2" />
            <ellipse cx="0" cy="0" rx="24" ry="26" fill="#FFFFFF" stroke="#3F2110" strokeWidth="2.6" />
            <path d="M-21 -3 Q-34 -16 -30 0 Q-26 12 -19 9 Z" fill="#FFFFFF" stroke="#3F2110" strokeWidth="2.2" />
            <circle cx="-5" cy="-9" r="6" fill="#FFF" stroke="#3F2110" strokeWidth="2" />
            <circle cx="9" cy="-9" r="6" fill="#FFF" stroke="#3F2110" strokeWidth="2" />
            <circle cx="-4" cy="-8" r="2.5" fill="#2A1508" />
            <circle cx="10" cy="-8" r="2.5" fill="#2A1508" />
            <path d="M-11 -11 H1 M3 -11 H15" stroke="#3F2110" strokeWidth="2.4" strokeLinecap="round" />
            <ellipse cx="2" cy="7" rx="4.5" ry="6" fill="#E53935" stroke="#3F2110" strokeWidth="2" />
            <path d="M-4 -1 L4 -6 L12 -1 L4 5 Z" fill="#FFA726" stroke="#3F2110" strokeWidth="2" />
          </g>
          <rect x="234" y="12" width="72" height="24" rx="12" fill="#FFE67D" stroke="#C87D00" strokeWidth="2" />
          <text x="270" y="28" textAnchor="middle" fill="#4E2E18" fontSize="12" fontWeight="900">100 m</text>
        </svg>
      );

    case "color-maze":
      return (
        <svg viewBox="0 0 320 200" className="h-full w-full" aria-hidden="true">
          <rect width="320" height="200" fill="#F6F4FF" />
          <circle cx="290" cy="24" r="36" fill="#6E44FF" opacity="0.14" />
          <circle cx="24" cy="180" r="30" fill="#FF2A9D" opacity="0.12" />
          {/* 3D Recessed Dark Maze Container */}
          <rect x="64" y="20" width="192" height="162" rx="16" fill="#454266" />
          {/* Pink painted path */}
          <path d="M84 40 H156 V112 H236 V160 H84 Z" fill="#FF2A9D" />
          {/* Grid lines */}
          <g stroke="rgba(255,255,255,0.14)" strokeWidth="1">
            <path d="M120 24 V178 M156 24 V178 M192 24 V178 M228 24 V178" />
            <path d="M68 62 H252 M68 98 H252 M68 134 H252" />
          </g>
          {/* Extruded 3D White Walls */}
          <g>
            <rect x="156" y="42" width="44" height="54" rx="8" fill="#D5D1EC" />
            <rect x="156" y="34" width="44" height="54" rx="8" fill="#FFFFFF" />
            <rect x="114" y="114" width="38" height="32" rx="8" fill="#D5D1EC" />
            <rect x="114" y="106" width="38" height="32" rx="8" fill="#FFFFFF" />
            {/* Outer white border walls */}
            <rect x="60" y="18" width="200" height="20" rx="8" fill="#D5D1EC" />
            <rect x="60" y="12" width="200" height="20" rx="8" fill="#FFFFFF" />
            <rect x="60" y="166" width="200" height="22" rx="8" fill="#D5D1EC" />
            <rect x="60" y="158" width="200" height="22" rx="8" fill="#FFFFFF" />
          </g>
          {/* Paint particles */}
          <circle cx="195" cy="140" r="3" fill="#FF66BA" />
          <circle cx="210" cy="148" r="2.5" fill="#FF1E8E" />
          <circle cx="182" cy="148" r="2.2" fill="#FF8AD0" />
          {/* 3D Golden Sphere */}
          <defs>
            <radialGradient id="cm-ball" cx="35%" cy="30%" r="65%">
              <stop offset="0%" stopColor="#FFF7A8" />
              <stop offset="50%" stopColor="#FFD014" />
              <stop offset="100%" stopColor="#D98200" />
            </radialGradient>
          </defs>
          <ellipse cx="222" cy="150" rx="13" ry="6" fill="rgba(0,0,0,0.28)" />
          <circle cx="222" cy="138" r="15" fill="url(#cm-ball)" />
          <ellipse cx="216" cy="132" rx="5" ry="3" fill="#FFF" opacity="0.75" />
        </svg>
      );

    case "neon-stack":
      return (
        <svg viewBox="0 0 320 200" className="h-full w-full" aria-hidden="true">
          <defs>
            <linearGradient id="ns-bg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1B1338" />
              <stop offset="100%" stopColor="#0E0E18" />
            </linearGradient>
          </defs>
          <rect width="320" height="200" fill="url(#ns-bg)" />
          <g stroke="rgba(255,255,255,0.06)" strokeWidth="1">
            <path d="M40 0 V200 M100 0 V200 M160 0 V200 M220 0 V200 M280 0 V200" />
          </g>
          {/* 3D Isometric Extruded Neon Stack Slabs */}
          {[
            { y: 152, w: 168, x: 76, top: "#38BDF8", side: "#0369A1" },
            { y: 128, w: 150, x: 85, top: "#A78BFA", side: "#5B21B6" },
            { y: 104, w: 132, x: 94, top: "#F472B6", side: "#9D174D" },
            { y: 80, w: 116, x: 102, top: "#FB923C", side: "#9A3412" },
          ].map((b, i) => (
            <g key={i}>
              <rect x={b.x} y={b.y + 7} width={b.w} height="18" rx="4" fill={b.side} />
              <rect x={b.x} y={b.y} width={b.w} height="18" rx="4" fill={b.top} />
              <rect x={b.x + 4} y={b.y + 2} width={b.w - 8} height="3" rx="1.5" fill="rgba(255,255,255,0.45)" />
            </g>
          ))}
          {/* Moving active glowing top slab */}
          <rect x="132" y="47" width="116" height="18" rx="4" fill="#B45309" />
          <rect x="132" y="40" width="116" height="18" rx="4" fill="#FACC15" />
          <text x="160" y="27" textAnchor="middle" fill="#67E8F9" fontSize="11" fontWeight="900">PERFECT ×5</text>
        </svg>
      );

    case "cafe-merge":
      return (
        <svg viewBox="0 0 320 200" className="h-full w-full" aria-hidden="true">
          <defs>
            <linearGradient id="cfm-bg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFFBF0" />
              <stop offset="100%" stopColor="#FDE2C4" />
            </linearGradient>
          </defs>
          <rect width="320" height="200" fill="url(#cfm-bg)" />
          {/* Jar walls */}
          <rect x="74" y="22" width="172" height="162" rx="18" fill="rgba(255,255,255,0.75)" stroke="#D9B18A" strokeWidth="6" />
          {/* Cute glossy 3D food spheres inside */}
          <circle cx="130" cy="144" r="30" fill="#CA8A04" stroke="#FEF08A" strokeWidth="3" />
          <circle cx="130" cy="144" r="20" fill="#FEF9C3" />
          <circle cx="130" cy="144" r="7" fill="#EF4444" />
          <circle cx="194" cy="148" r="24" fill="#DC2626" stroke="#FECACA" strokeWidth="3" />
          <circle cx="194" cy="148" r="15" fill="#FEF08A" />
          <circle cx="176" cy="108" r="20" fill="#EA580C" stroke="#FED7AA" strokeWidth="3" />
          <circle cx="122" cy="100" r="17" fill="#6D28D9" stroke="#DDD6FE" strokeWidth="3" />
          {/* Dropping samosa */}
          <line x1="160" y1="36" x2="160" y2="108" stroke="rgba(30,30,30,0.2)" strokeDasharray="4 4" strokeWidth="2" />
          <circle cx="160" cy="48" r="16" fill="#F59E0B" stroke="#FEF08A" strokeWidth="3" />
        </svg>
      );

    case "connect4":
      return (
        <svg viewBox="0 0 320 200" className="h-full w-full" aria-hidden="true">
          <rect width="320" height="200" fill="#EEF4FF" />
          {/* 3D Royal Cobalt Rack */}
          <rect x="44" y="24" width="232" height="162" rx="20" fill="#102563" />
          <rect x="44" y="18" width="232" height="158" rx="20" fill="#1E40AF" stroke="#3B82F6" strokeWidth="2.5" />
          {[0, 1, 2, 3, 4, 5].map((c) =>
            [0, 1, 2, 3].map((r) => {
              const cx = 74 + c * 34;
              const cy = 46 + r * 32;
              const isOrange =
                (r === 3 && (c === 1 || c === 2 || c === 3 || c === 4)) ||
                (r === 2 && c === 0);
              const isGold =
                (r === 2 && (c === 2 || c === 3)) ||
                (r === 3 && c === 0) ||
                (r === 1 && c === 2);
              return (
                <g key={`${c}-${r}`}>
                  <circle cx={cx} cy={cy} r="12" fill="#0F172A" />
                  {isOrange && (
                    <circle cx={cx} cy={cy} r="11" fill="#F55905" stroke="#FF9A5C" strokeWidth="2" />
                  )}
                  {isGold && (
                    <circle cx={cx} cy={cy} r="11" fill="#FACC15" stroke="#FEF08A" strokeWidth="2" />
                  )}
                </g>
              );
            }),
          )}
          {/* Winning 4 glow */}
          <line x1="108" y1="142" x2="210" y2="142" stroke="#FFF" strokeWidth="3.5" strokeLinecap="round" opacity="0.85" />
        </svg>
      );

    case "bolt":
      return (
        <svg viewBox="0 0 320 200" className="h-full w-full" aria-hidden="true">
          <defs>
            <linearGradient id="bt-bg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#161A2E" />
              <stop offset="100%" stopColor="#262D4D" />
            </linearGradient>
          </defs>
          <rect width="320" height="200" fill="url(#bt-bg)" />
          <g transform="translate(86, 26)">
            <rect width="148" height="148" rx="18" fill="#1F2544" stroke="#3B4578" strokeWidth="2" />
            {[0, 1, 2].map((r) =>
              [0, 1, 2].map((c) => (
                <rect
                  key={`${r}-${c}`}
                  x={10 + c * 44}
                  y={10 + r * 44}
                  width="38"
                  height="38"
                  rx="10"
                  fill="#2C345E"
                  stroke="#495694"
                  strokeWidth="1.5"
                />
              )),
            )}
            {/* Neon X */}
            <path d="M18 18 L39 39 M39 18 L18 39" stroke="#F55905" strokeWidth="5" strokeLinecap="round" />
            <path d="M62 62 L83 83 M83 62 L62 83" stroke="#F55905" strokeWidth="5" strokeLinecap="round" />
            <path d="M106 106 L127 127 M127 106 L106 127" stroke="#F55905" strokeWidth="5" strokeLinecap="round" />
            {/* Neon O */}
            <circle cx="117" cy="29" r="10.5" fill="none" stroke="#38BDF8" strokeWidth="5" />
            <circle cx="29" cy="117" r="10.5" fill="none" stroke="#38BDF8" strokeWidth="5" />
            {/* Laser Win Line */}
            <line x1="16" y1="16" x2="130" y2="130" stroke="#FDE047" strokeWidth="3.5" strokeLinecap="round" />
          </g>
        </svg>
      );

    case "chess":
      return (
        <svg viewBox="0 0 320 200" className="h-full w-full" aria-hidden="true">
          <rect width="320" height="200" fill="#2B1A12" />
          <g transform="translate(80, 20)">
            <rect x="-8" y="-8" width="176" height="176" rx="14" fill="#4A2B18" stroke="#D99B4E" strokeWidth="3" />
            {[0, 1, 2, 3].map((r) =>
              [0, 1, 2, 3].map((c) => (
                <rect
                  key={`${r}-${c}`}
                  x={c * 40}
                  y={r * 40}
                  width="40"
                  height="40"
                  fill={(r + c) % 2 === 0 ? "#F5E1C8" : "#B46939"}
                />
              )),
            )}
            {/* Crown / King & Queen silhouettes */}
            <g transform="translate(20, 12)">
              <path d="M8 22 L4 8 L14 14 L20 4 L26 14 L36 8 L32 22 Z" fill="#FFFDF8" stroke="#2D1B10" strokeWidth="2" />
              <rect x="7" y="23" width="26" height="6" rx="2" fill="#FFFDF8" stroke="#2D1B10" strokeWidth="2" />
            </g>
            <g transform="translate(100, 92)">
              <path d="M8 24 L4 10 L14 15 L20 5 L26 15 L36 10 L32 24 Z" fill="#1E293B" stroke="#F8FAFC" strokeWidth="1.8" />
              <rect x="7" y="25" width="26" height="6" rx="2" fill="#1E293B" stroke="#F8FAFC" strokeWidth="1.8" />
            </g>
          </g>
        </svg>
      );

    case "imposter":
      return (
        <svg viewBox="0 0 320 200" className="h-full w-full" aria-hidden="true">
          <defs>
            <radialGradient id="imp-spot" cx="50%" cy="40%" r="60%">
              <stop offset="0%" stopColor="#881337" />
              <stop offset="100%" stopColor="#181224" />
            </radialGradient>
          </defs>
          <rect width="320" height="200" fill="url(#imp-spot)" />
          {/* Dossier cards */}
          <rect x="64" y="42" width="76" height="114" rx="12" transform="rotate(-10 102 99)" fill="#2D243F" stroke="#64748B" strokeWidth="2" />
          <rect x="180" y="42" width="76" height="114" rx="12" transform="rotate(10 218 99)" fill="#2D243F" stroke="#64748B" strokeWidth="2" />
          <rect x="116" y="26" width="88" height="136" rx="14" fill="#FFF7ED" stroke="#F43F5E" strokeWidth="3" />
          {/* Spy Mask */}
          <path d="M132 76 Q160 64 188 76 Q186 96 172 98 Q160 92 148 98 Q134 96 132 76 Z" fill="#1E1E1E" />
          <circle cx="147" cy="84" r="5" fill="#FFF" />
          <circle cx="173" cy="84" r="5" fill="#FFF" />
          <rect x="128" y="114" width="64" height="18" rx="4" fill="#E11D48" />
          <text x="160" y="127" textAnchor="middle" fill="#FFF" fontSize="9.5" fontWeight="900">IMPOSTER</text>
        </svg>
      );

    case "draw":
      return (
        <svg viewBox="0 0 320 200" className="h-full w-full" aria-hidden="true">
          <rect width="320" height="200" fill="#E0F2FE" />
          {/* Easel board */}
          <rect x="44" y="18" width="232" height="148" rx="16" fill="#1E293B" stroke="#38BDF8" strokeWidth="4" />
          {/* Painted Rainbow + Coffee doodle */}
          <path d="M84 128 Q145 50 206 128" fill="none" stroke="#F55905" strokeWidth="8" strokeLinecap="round" />
          <path d="M100 128 Q145 70 190 128" fill="none" stroke="#FACC15" strokeWidth="8" strokeLinecap="round" />
          <path d="M116 128 Q145 92 174 128" fill="none" stroke="#34D399" strokeWidth="8" strokeLinecap="round" />
          {/* Brush */}
          <path d="M214 54 L252 92" stroke="#FBBF24" strokeWidth="8" strokeLinecap="round" />
          <circle cx="212" cy="52" r="8" fill="#F43F5E" />
          {/* Paint dots */}
          {["#F55905", "#FACC15", "#34D399", "#38BDF8", "#F43F5E"].map((c, idx) => (
            <circle key={c} cx={92 + idx * 34} cy="180" r="8" fill={c} stroke="#FFF" strokeWidth="2" />
          ))}
        </svg>
      );

    case "memory":
      return (
        <svg viewBox="0 0 320 200" className="h-full w-full" aria-hidden="true">
          <rect width="320" height="200" fill="#FEF3C7" />
          {/* 3D Flipping Spice Match Cards */}
          {[
            { x: 46, y: 24, bg: "#FFFFFF", border: "#10B981", icon: "🥭" },
            { x: 124, y: 24, bg: "#F55905", border: "#C2410C", icon: "✦" },
            { x: 202, y: 24, bg: "#FFFFFF", border: "#10B981", icon: "🥭" },
            { x: 46, y: 106, bg: "#F55905", border: "#C2410C", icon: "✦" },
            { x: 124, y: 106, bg: "#FFF7ED", border: "#F55905", icon: "🍵" },
            { x: 202, y: 106, bg: "#FFF7ED", border: "#F55905", icon: "🍵" },
          ].map((card, i) => (
            <g key={i}>
              <rect x={card.x} y={card.y + 5} width="68" height="68" rx="14" fill={card.border} />
              <rect x={card.x} y={card.y} width="68" height="68" rx="14" fill={card.bg} stroke={card.border} strokeWidth="2.5" />
              <text
                x={card.x + 34}
                y={card.y + 44}
                textAnchor="middle"
                fontSize={card.icon === "✦" ? "26" : "30"}
                fill={card.icon === "✦" ? "#FFE4C4" : "#1E1E1E"}
              >
                {card.icon}
              </text>
            </g>
          ))}
        </svg>
      );
  }
}
