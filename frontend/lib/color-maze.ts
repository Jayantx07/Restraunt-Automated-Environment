export type MazeDirection = "up" | "down" | "left" | "right";

export interface ColorMazeTheme {
  id: string;
  name: string;
  paintStart: string;
  paintEnd: string;
  paintTileLine: string;
  ballLight: string;
  ballMid: string;
  ballDark: string;
  particleColor: string;
  floorBg: string;
  floorGrid: string;
  wallTop: string;
  wallBevel: string;
  hudAccent: string;
  hudPillBg: string;
  hudPillText: string;
}

export const COLOR_MAZE_THEMES: readonly ColorMazeTheme[] = [
  {
    id: "magenta-gold",
    name: "Neon Berry",
    paintStart: "#FF2A9D",
    paintEnd: "#FF66BA",
    paintTileLine: "rgba(255, 255, 255, 0.22)",
    ballLight: "#FFF494",
    ballMid: "#FFD014",
    ballDark: "#E39000",
    particleColor: "#FF1E8E",
    floorBg: "#464366",
    floorGrid: "rgba(255, 255, 255, 0.08)",
    wallTop: "#FFFFFF",
    wallBevel: "#D7D4EC",
    hudAccent: "#6E44FF",
    hudPillBg: "#EAE4FF",
    hudPillText: "#5B3FD9",
  },
  {
    id: "cyan-coral",
    name: "Electric Aqua",
    paintStart: "#00C6FF",
    paintEnd: "#3BE8B0",
    paintTileLine: "rgba(255, 255, 255, 0.22)",
    ballLight: "#FFE8C8",
    ballMid: "#FF7832",
    ballDark: "#D44800",
    particleColor: "#00D2FF",
    floorBg: "#343B5C",
    floorGrid: "rgba(255, 255, 255, 0.08)",
    wallTop: "#FFFFFF",
    wallBevel: "#CFD8EE",
    hudAccent: "#0EA5E9",
    hudPillBg: "#E0F2FE",
    hudPillText: "#0369A1",
  },
  {
    id: "tangerine-lime",
    name: "Sunset Pop",
    paintStart: "#FF5E1A",
    paintEnd: "#FF9F1C",
    paintTileLine: "rgba(255, 255, 255, 0.22)",
    ballLight: "#E8FFAA",
    ballMid: "#7ED957",
    ballDark: "#389E1E",
    particleColor: "#FF6B1A",
    floorBg: "#41395E",
    floorGrid: "rgba(255, 255, 255, 0.08)",
    wallTop: "#FFFFFF",
    wallBevel: "#DFD7EE",
    hudAccent: "#F55905",
    hudPillBg: "#FFF2EA",
    hudPillText: "#C2410C",
  },
  {
    id: "emerald-berry",
    name: "Mint Glow",
    paintStart: "#10B981",
    paintEnd: "#34D399",
    paintTileLine: "rgba(255, 255, 255, 0.22)",
    ballLight: "#FFD6EC",
    ballMid: "#FF4D94",
    ballDark: "#C81E68",
    particleColor: "#10B981",
    floorBg: "#3A3E5B",
    floorGrid: "rgba(255, 255, 255, 0.08)",
    wallTop: "#FFFFFF",
    wallBevel: "#D2DCEF",
    hudAccent: "#059669",
    hudPillBg: "#D1FAE5",
    hudPillText: "#065F46",
  },
  {
    id: "violet-sun",
    name: "Royal Pulse",
    paintStart: "#7C3AED",
    paintEnd: "#C084FC",
    paintTileLine: "rgba(255, 255, 255, 0.22)",
    ballLight: "#FFF59D",
    ballMid: "#FACC15",
    ballDark: "#CA8A04",
    particleColor: "#A855F7",
    floorBg: "#393758",
    floorGrid: "rgba(255, 255, 255, 0.08)",
    wallTop: "#FFFFFF",
    wallBevel: "#D9D3ED",
    hudAccent: "#7C3AED",
    hudPillBg: "#EDE9FE",
    hudPillText: "#5B21B6",
  },
];

export interface ColorMazeLevel {
  levelNumber: number;
  rows: number;
  cols: number;
  walls: boolean[][]; // true = 3D white wall, false = walkable floor
  start: { row: number; col: number };
  totalFloorTiles: number;
  theme: ColorMazeTheme;
}

export interface SlideResult {
  from: { row: number; col: number };
  to: { row: number; col: number };
  path: Array<{ row: number; col: number }>;
  moved: boolean;
}

export const COLOR_MAZE_PROGRESS_KEY = "smart_dining_color_maze_level_v1";

const HANDCRAFTED_MAZES: ReadonlyArray<{
  grid: readonly string[];
  start: { row: number; col: number };
}> = [
  // Level 1: Iconic Screenshot 4 style bright L-corridor + pocket loop
  {
    grid: [
      "#######",
      "#..#..#",
      "#..#..#",
      "#.....#",
      "#.##.##",
      "#....##",
      "#.#..##",
      "#######",
    ],
    start: { row: 6, col: 1 },
  },
  // Level 2: Twin islands with offset stops
  {
    grid: [
      "#######",
      "##....#",
      "#.....#",
      "#.##..#",
      "#.##..#",
      "#....##",
      "#######",
    ],
    start: { row: 1, col: 2 },
  },
  // Level 3: Asymmetric step corridors
  {
    grid: [
      "########",
      "#.##...#",
      "#.#...##",
      "#.....##",
      "#......#",
      "#......#",
      "###....#",
      "########",
    ],
    start: { row: 3, col: 1 },
  },
  // Level 4: S-bend chambers
  {
    grid: [
      "########",
      "#...#..#",
      "#...#.##",
      "#.....##",
      "##.....#",
      "##...#.#",
      "#....#.#",
      "########",
    ],
    start: { row: 3, col: 4 },
  },
  // Level 5: Central pillar bridge
  {
    grid: [
      "########",
      "#......#",
      "#......#",
      "#####..#",
      "####..##",
      "#......#",
      "#......#",
      "########",
    ],
    start: { row: 5, col: 4 },
  },
  // Level 6: Courtyard blocks
  {
    grid: [
      "#########",
      "###.....#",
      "#.......#",
      "#.......#",
      "#.....###",
      "#.###.###",
      "#.#.....#",
      "##......#",
      "#########",
    ],
    start: { row: 1, col: 6 },
  },
  // Level 7: Zig-zag fortress
  {
    grid: [
      "#########",
      "#.##....#",
      "#.......#",
      "#.....###",
      "#.......#",
      "#.......#",
      "#...#...#",
      "#..##.###",
      "#########",
    ],
    start: { row: 3, col: 3 },
  },
  // Level 8: Offset courtyard
  {
    grid: [
      "#########",
      "#..##...#",
      "#.....#.#",
      "#.#..##.#",
      "#.#.....#",
      "#.#..#..#",
      "#....#..#",
      "#.....###",
      "#########",
    ],
    start: { row: 7, col: 2 },
  },
  // Level 9: Twin spiral pockets
  {
    grid: [
      "#########",
      "#.....###",
      "#.......#",
      "#.......#",
      "####....#",
      "#...##..#",
      "#.##....#",
      "#......##",
      "#########",
    ],
    start: { row: 1, col: 4 },
  },
  // Level 10: Boss Grid
  {
    grid: [
      "##########",
      "#...#....#",
      "#...##...#",
      "##..##...#",
      "##......##",
      "#........#",
      "#...#....#",
      "#...#....#",
      "#.......##",
      "##########",
    ],
    start: { row: 2, col: 6 },
  },
];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DIR_DELTAS: Record<MazeDirection, readonly [number, number]> = {
  up: [-1, 0],
  down: [1, 0],
  left: [0, -1],
  right: [0, 1],
};

const ALL_DIRS: readonly MazeDirection[] = ["up", "down", "left", "right"];

export function slideBall(
  walls: ReadonlyArray<ReadonlyArray<boolean>>,
  pos: { row: number; col: number },
  dir: MazeDirection,
): SlideResult {
  const [dr, dc] = DIR_DELTAS[dir];
  const rows = walls.length;
  const cols = walls[0]?.length ?? 0;
  let r = pos.row;
  let c = pos.col;
  const path: Array<{ row: number; col: number }> = [{ row: r, col: c }];

  while (true) {
    const nr = r + dr;
    const nc = c + dc;
    if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) break;
    if (walls[nr]?.[nc] !== false) break;
    r = nr;
    c = nc;
    path.push({ row: r, col: c });
  }

  return {
    from: pos,
    to: { row: r, col: c },
    path,
    moved: r !== pos.row || c !== pos.col,
  };
}

function buildLevelFromWalls(
  levelNumber: number,
  walls: boolean[][],
  start: { row: number; col: number },
): ColorMazeLevel {
  const rows = walls.length;
  const cols = walls[0]?.length ?? 0;
  let totalFloorTiles = 0;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (!walls[r][c]) totalFloorTiles += 1;
    }
  }
  const theme =
    COLOR_MAZE_THEMES[(levelNumber - 1) % COLOR_MAZE_THEMES.length] ??
    COLOR_MAZE_THEMES[0];

  return {
    levelNumber,
    rows,
    cols,
    walls,
    start,
    totalFloorTiles,
    theme,
  };
}

/**
 * Checks whether all floor tiles are reachable and can be painted in sequence.
 * First checks the ultra-fast Strongly Connected Slide Graph condition (O(V) time);
 * if not strongly connected, runs a bounded best-first/BFS state solver over bitmasks.
 */
export function isColorMazeSolvable(
  walls: ReadonlyArray<ReadonlyArray<boolean>>,
  start: { row: number; col: number },
  fastSccOnly = false,
): boolean {
  const rows = walls.length;
  const cols = walls[0]?.length ?? 0;
  if (walls[start.row]?.[start.col] !== false) return false;

  const tileIndex = new Map<number, number>();
  const tiles: Array<{ row: number; col: number }> = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (!walls[r][c]) {
        tileIndex.set(r * cols + c, tiles.length);
        tiles.push({ row: r, col: c });
      }
    }
  }
  if (tiles.length === 0) return false;
  if (tiles.length === 1) return true;

  // Build slide transition graph from reachable stop positions
  const adj = new Map<number, Set<number>>();
  const revAdj = new Map<number, Set<number>>();
  const coveredTiles = new Set<number>();
  const startIdx = tileIndex.get(start.row * cols + start.col)!;
  coveredTiles.add(startIdx);

  const visitedStops = new Set<number>([startIdx]);
  const queue: number[] = [startIdx];

  while (queue.length > 0) {
    const u = queue.shift()!;
    const pos = tiles[u];
    for (const dir of ALL_DIRS) {
      const res = slideBall(walls, pos, dir);
      if (!res.moved) continue;
      for (const p of res.path) {
        coveredTiles.add(tileIndex.get(p.row * cols + p.col)!);
      }
      const v = tileIndex.get(res.to.row * cols + res.to.col)!;
      if (!adj.has(u)) adj.set(u, new Set());
      adj.get(u)!.add(v);
      if (!revAdj.has(v)) revAdj.set(v, new Set());
      revAdj.get(v)!.add(u);
      if (!visitedStops.has(v)) {
        visitedStops.add(v);
        queue.push(v);
      }
    }
  }

  // Must at least cover all walkable floor tiles from start
  if (coveredTiles.size < tiles.length) return false;

  // Fast check: Can every reachable stop node return to `startIdx`?
  // If yes, all visited stops are in one strongly connected component covering every tile!
  const canReturn = new Set<number>([startIdx]);
  const revQueue: number[] = [startIdx];
  while (revQueue.length > 0) {
    const cur = revQueue.shift()!;
    for (const prev of revAdj.get(cur) ?? []) {
      if (!canReturn.has(prev)) {
        canReturn.add(prev);
        revQueue.push(prev);
      }
    }
  }

  if (canReturn.size === visitedStops.size) {
    return true;
  }

  if (fastSccOnly) return false;

  // Fallback exact bitmask BFS/best-first search for intentional dead-end levels
  if (tiles.length > 60) return false;
  const lowBits = Math.min(30, tiles.length);
  const highBits = Math.max(0, tiles.length - 30);
  const fullLo = lowBits === 30 ? 0x3fffffff : (1 << lowBits) - 1;
  const fullHi = highBits === 30 ? 0x3fffffff : (1 << highBits) - 1;
  const initLo = startIdx < 30 ? 1 << startIdx : 0;
  const initHi = startIdx >= 30 ? 1 << (startIdx - 30) : 0;

  const seen = new Set<string>([`${startIdx}:${initLo}:${initHi}`]);
  const bfs: Array<{ pos: number; lo: number; hi: number }> = [
    { pos: startIdx, lo: initLo, hi: initHi },
  ];
  let head = 0;

  while (head < bfs.length && seen.size < 12000) {
    const cur = bfs[head++];
    if (cur.lo === fullLo && cur.hi === fullHi) return true;

    const posObj = tiles[cur.pos];
    for (const dir of ALL_DIRS) {
      const res = slideBall(walls, posObj, dir);
      if (!res.moved) continue;
      let nextLo = cur.lo;
      let nextHi = cur.hi;
      for (const p of res.path) {
        const bit = tileIndex.get(p.row * cols + p.col)!;
        if (bit < 30) nextLo |= 1 << bit;
        else nextHi |= 1 << (bit - 30);
      }
      const nextPos = tileIndex.get(res.to.row * cols + res.to.col)!;
      if (nextLo === fullLo && nextHi === fullHi) return true;
      const key = `${nextPos}:${nextLo}:${nextHi}`;
      if (!seen.has(key)) {
        seen.add(key);
        bfs.push({ pos: nextPos, lo: nextLo, hi: nextHi });
      }
    }
  }

  return false;
}

function generateProceduralMaze(levelNumber: number): ColorMazeLevel {
  const tier = Math.min(4, Math.floor((levelNumber - 11) / 8));
  const innerRows = 6 + (tier >= 2 ? 1 : 0) + (tier >= 4 ? 1 : 0);
  const innerCols = 6 + (tier >= 1 ? 1 : 0) + (tier >= 3 ? 1 : 0);
  const rows = innerRows + 2;
  const cols = innerCols + 2;

  for (let attempt = 0; attempt < 80; attempt += 1) {
    const rng = mulberry32(levelNumber * 7919 + attempt * 104729 + 17);
    const walls: boolean[][] = Array.from({ length: rows }, () =>
      Array.from({ length: cols }, () => true),
    );

    // Carve an initial open floor minus sparse solid pillars/blocks
    for (let r = 1; r <= innerRows; r += 1) {
      for (let c = 1; c <= innerCols; c += 1) {
        walls[r][c] = false;
      }
    }

    // Place 2x1, 1x2, or 1x1 interior obstacle islands so corridors feel crisp like Screenshot 4
    const blockCount = 3 + tier + Math.floor(rng() * 3);
    for (let b = 0; b < blockCount; b += 1) {
      const br = 1 + Math.floor(rng() * innerRows);
      const bc = 1 + Math.floor(rng() * innerCols);
      const shape = rng();
      walls[br][bc] = true;
      if (shape < 0.35 && bc + 1 <= innerCols) {
        walls[br][bc + 1] = true;
      } else if (shape < 0.7 && br + 1 <= innerRows) {
        walls[br + 1][bc] = true;
      }
    }

    // Keep outer perimeter frame clean or carve small corners for variety
    if (rng() < 0.45) {
      walls[1][1] = true;
    }
    if (rng() < 0.45) {
      walls[innerRows][innerCols] = true;
    }

    // Collect floor tiles and pick a corner/edge start
    const floors: Array<{ row: number; col: number }> = [];
    for (let r = 1; r <= innerRows; r += 1) {
      for (let c = 1; c <= innerCols; c += 1) {
        if (!walls[r][c]) floors.push({ row: r, col: c });
      }
    }

    if (floors.length < 14 || floors.length > 48) continue;
    const start = floors[Math.floor(rng() * floors.length)];

    if (isColorMazeSolvable(walls, start, true)) {
      return buildLevelFromWalls(levelNumber, walls, start);
    }
  }

  // Deterministic guaranteed fallback if all 80 random tries failed
  const fallback = HANDCRAFTED_MAZES[(levelNumber - 1) % HANDCRAFTED_MAZES.length];
  const walls = fallback.grid.map((row) =>
    row.split("").map((ch) => ch === "#"),
  );
  return buildLevelFromWalls(levelNumber, walls, fallback.start);
}

export function getColorMazeLevel(levelNumber: number): ColorMazeLevel {
  const safeLevel = Math.max(1, Math.floor(levelNumber));
  if (safeLevel <= HANDCRAFTED_MAZES.length) {
    const spec = HANDCRAFTED_MAZES[safeLevel - 1];
    const walls = spec.grid.map((row) => row.split("").map((ch) => ch === "#"));
    return buildLevelFromWalls(safeLevel, walls, spec.start);
  }
  return generateProceduralMaze(safeLevel);
}

export function getColorMazeCampaignTier(mazeLevel: number): number {
  return Math.min(10, Math.max(1, 1 + Math.floor((Math.max(1, mazeLevel) - 1) / 5)));
}

export function loadSavedColorMazeLevel(): number {
  if (typeof window === "undefined") return 1;
  try {
    const raw = window.localStorage.getItem(COLOR_MAZE_PROGRESS_KEY);
    const val = Math.floor(Number(raw ?? 1) || 1);
    return Math.max(1, val);
  } catch {
    return 1;
  }
}

export function saveColorMazeLevel(level: number): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      COLOR_MAZE_PROGRESS_KEY,
      String(Math.max(1, Math.floor(level))),
    );
  } catch {
    // Ignore storage quota errors
  }
}
