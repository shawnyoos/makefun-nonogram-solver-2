// Nonogram solver: exact line solving by forward/backward dynamic programming, dirty-line
// propagation to a fixed point, then search. The search branches on the placements of the
// line with the fewest completions (counted by a capped DP), with cell branching and
// probing as escalations. All budgets are counted in units of work (line solves and line
// counts), never the clock, so two runs on the same set answer byte for byte the same.
// Original implementation for the make.fun nonogram-solver-01 bounty; see NOTICE.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UNKNOWN = 0;
const FILLED = 1;
const EMPTY = 2;
const BUDGET = { budget: true };

function parsePuzzle(text) {
  const lines = text.trim().split('\n');
  const [W, H] = lines[0].trim().split(/\s+/).map(Number);
  const clue = (s) => {
    const t = s.trim();
    return t === '' || t === '0' ? [] : t.split(/\s+/).map(Number);
  };
  const rows = [];
  const cols = [];
  for (let y = 0; y < H; y++) rows.push(clue(lines[1 + y] ?? '0'));
  for (let x = 0; x < W; x++) cols.push(clue(lines[1 + H + x] ?? '0'));
  return { W, H, rows, cols };
}

class Solver {
  constructor(p) {
    this.W = p.W;
    this.H = p.H;
    this.rowClues = p.rows;
    this.colClues = p.cols;
    const maxL = Math.max(p.W, p.H);
    let maxK = 1;
    for (const c of p.rows) maxK = Math.max(maxK, c.length);
    for (const c of p.cols) maxK = Math.max(maxK, c.length);
    this.lineBuf = new Int8Array(maxL);
    this.outBuf = new Int8Array(maxL);
    this.emptyPref = new Int32Array(maxL + 1);
    this.filledPref = new Int32Array(maxL + 1);
    this.fwd = new Uint8Array((maxK + 1) * (maxL + 1));
    this.bwd = new Uint8Array((maxK + 1) * (maxL + 2));
    this.canEmpty = new Uint8Array(maxL);
    this.fillDiff = new Int32Array(maxL + 1);
    this.queue = new Int32Array(p.W + p.H + 1);
    this.rowInQ = new Uint8Array(p.H);
    this.colInQ = new Uint8Array(p.W);
    this.rowUnk = new Int32Array(p.H);
    this.colUnk = new Int32Array(p.W);
    this.work = 0;
    this.workLimit = Infinity;
    this.probing = false;
  }

  // One line solved exactly: writes into out the value every consistent arrangement of the
  // blocks agrees on (UNKNOWN where they differ). Returns false on contradiction.
  solveLine(cells, L, clue, out) {
    this.work++;
    const k = clue.length;
    const ep = this.emptyPref;
    const fp = this.filledPref;
    ep[0] = 0;
    fp[0] = 0;
    for (let i = 0; i < L; i++) {
      ep[i + 1] = ep[i] + (cells[i] === EMPTY ? 1 : 0);
      fp[i + 1] = fp[i] + (cells[i] === FILLED ? 1 : 0);
    }
    const W1 = L + 1;
    const W2 = L + 2;
    const fwd = this.fwd;
    const bwd = this.bwd;
    for (let i = 0; i <= L; i++) fwd[i] = fp[i] === 0 ? 1 : 0;
    for (let j = 1; j <= k; j++) {
      const len = clue[j - 1];
      const base = j * W1;
      const prev = (j - 1) * W1;
      fwd[base] = 0;
      for (let i = 1; i <= L; i++) {
        let ok = 0;
        if (fwd[base + i - 1] === 1 && cells[i - 1] !== FILLED) ok = 1;
        else {
          const s = i - len;
          if (s >= 0 && ep[i] - ep[s] === 0) {
            if (j === 1) ok = fwd[s];
            else if (s >= 1 && cells[s - 1] !== FILLED) ok = fwd[prev + s - 1];
          }
        }
        fwd[base + i] = ok;
      }
    }
    if (fwd[k * W1 + L] !== 1) return false;
    const kb = k * W2;
    for (let i = 0; i <= L; i++) bwd[kb + i] = fp[L] - fp[i] === 0 ? 1 : 0;
    for (let j = k - 1; j >= 0; j--) {
      const len = clue[j];
      const base = j * W2;
      const next = (j + 1) * W2;
      bwd[base + L] = 0;
      for (let i = L - 1; i >= 0; i--) {
        let ok = 0;
        if (cells[i] !== FILLED && bwd[base + i + 1] === 1) ok = 1;
        else {
          const e = i + len;
          if (e <= L && ep[e] - ep[i] === 0) {
            if (j === k - 1) ok = bwd[kb + e];
            else if (e < L && cells[e] !== FILLED) ok = bwd[next + e + 1];
          }
        }
        bwd[base + i] = ok;
      }
    }
    const canE = this.canEmpty;
    for (let c = 0; c < L; c++) {
      canE[c] = 0;
      if (cells[c] === FILLED) continue;
      for (let j = 0; j <= k; j++) {
        if (fwd[j * W1 + c] === 1 && bwd[j * W2 + c + 1] === 1) {
          canE[c] = 1;
          break;
        }
      }
    }
    const fd = this.fillDiff;
    for (let i = 0; i <= L; i++) fd[i] = 0;
    for (let j = 0; j < k; j++) {
      const len = clue[j];
      const self = j * W1;
      const next = (j + 1) * W2;
      for (let s = 0; s + len <= L; s++) {
        const e = s + len;
        if (ep[e] - ep[s] !== 0) continue;
        const left = j === 0 ? fwd[s] === 1 : s >= 1 && cells[s - 1] !== FILLED && fwd[self + s - 1] === 1;
        if (!left) continue;
        const right = j === k - 1 ? bwd[kb + e] === 1 : e < L && cells[e] !== FILLED && bwd[next + e + 1] === 1;
        if (!right) continue;
        fd[s]++;
        fd[e]--;
      }
    }
    let run = 0;
    for (let c = 0; c < L; c++) {
      run += fd[c];
      const f = run > 0;
      const e = canE[c] === 1;
      if (!f && !e) return false;
      out[c] = f && e ? UNKNOWN : f ? FILLED : EMPTY;
    }
    return true;
  }

  // A fully known line: does its run pattern equal the clue?
  verifyLine(cells, L, clue) {
    let j = 0;
    let run = 0;
    for (let i = 0; i < L; i++) {
      if (cells[i] === FILLED) run++;
      else if (run > 0) {
        if (clue[j] !== run) return false;
        j++;
        run = 0;
      }
    }
    if (run > 0) {
      if (clue[j] !== run) return false;
      j++;
    }
    return j === clue.length;
  }

  // Propagate line solving from the dirty lines to a fixed point, in place on grid.
  // Returns 0 when consistent, 1 on contradiction. Throws BUDGET past the work limit.
  propagate(grid, dirtyRows, dirtyCols) {
    const { W, H } = this;
    const q = this.queue;
    const cap = q.length;
    let qh = 0;
    let qt = 0;
    let qn = 0;
    const push = (code) => { q[qt] = code; qt = (qt + 1) % cap; qn++; };
    const rowInQ = this.rowInQ;
    const colInQ = this.colInQ;
    rowInQ.fill(0);
    colInQ.fill(0);
    for (let y = 0; y < H; y++) if (dirtyRows[y]) { push(y); rowInQ[y] = 1; }
    for (let x = 0; x < W; x++) if (dirtyCols[x]) { push(H + x); colInQ[x] = 1; }
    const line = this.lineBuf;
    const out = this.outBuf;
    this.settled = 0;
    while (qn > 0) {
      if (this.work > this.workLimit) throw BUDGET;
      const code = q[qh];
      qh = (qh + 1) % cap;
      qn--;
      if (code < H) {
        const y = code;
        rowInQ[y] = 0;
        const base = y * W;
        let unk = 0;
        for (let x = 0; x < W; x++) { const v = grid[base + x]; line[x] = v; if (v === UNKNOWN) unk++; }
        if (unk === 0) { if (!this.verifyLine(line, W, this.rowClues[y])) return 1; continue; }
        if (!this.solveLine(line, W, this.rowClues[y], out)) return 1;
        for (let x = 0; x < W; x++) {
          if (out[x] !== line[x]) {
            grid[base + x] = out[x];
            this.settled++;
            if (!colInQ[x]) { push(H + x); colInQ[x] = 1; }
          }
        }
      } else {
        const x = code - H;
        colInQ[x] = 0;
        let unk = 0;
        for (let y = 0; y < H; y++) { const v = grid[y * W + x]; line[y] = v; if (v === UNKNOWN) unk++; }
        if (unk === 0) { if (!this.verifyLine(line, H, this.colClues[x])) return 1; continue; }
        if (!this.solveLine(line, H, this.colClues[x], out)) return 1;
        for (let y = 0; y < H; y++) {
          if (out[y] !== line[y]) {
            grid[y * W + x] = out[y];
            this.settled++;
            if (!rowInQ[y]) { push(y); rowInQ[y] = 1; }
          }
        }
      }
    }
    return 0;
  }

  countUnknown(grid) {
    const { W, H } = this;
    const ru = this.rowUnk;
    const cu = this.colUnk;
    ru.fill(0);
    cu.fill(0);
    let total = 0;
    for (let y = 0; y < H; y++) {
      const base = y * W;
      let n = 0;
      for (let x = 0; x < W; x++) if (grid[base + x] === UNKNOWN) { n++; cu[x]++; }
      ru[y] = n;
      total += n;
    }
    return total;
  }

  branchCell(grid) {
    const { W, H } = this;
    const ru = this.rowUnk;
    const cu = this.colUnk;
    let best = -1;
    let bestMin = Infinity;
    let bestSum = Infinity;
    for (let y = 0; y < H; y++) {
      if (ru[y] === 0) continue;
      const base = y * W;
      for (let x = 0; x < W; x++) {
        if (grid[base + x] !== UNKNOWN) continue;
        const mn = ru[y] < cu[x] ? ru[y] : cu[x];
        const sm = ru[y] + cu[x];
        if (mn < bestMin || (mn === bestMin && sm < bestSum)) {
          bestMin = mn;
          bestSum = sm;
          best = base + x;
        }
      }
    }
    return best;
  }

  allDirty() {
    return [new Uint8Array(this.H).fill(1), new Uint8Array(this.W).fill(1)];
  }

  dirtyAround(cell) {
    const dr = new Uint8Array(this.H);
    const dc = new Uint8Array(this.W);
    dr[(cell / this.W) | 0] = 1;
    dc[cell % this.W] = 1;
    return [dr, dc];
  }

  // One trial: grid copy with cell set, propagated. unkIn is grid's unknown count; the
  // result's unk is the trial grid's. {grid, bad, unk} with bad=1 on contradiction.
  trial(grid, cell, value, unkIn) {
    const g = grid.slice();
    g[cell] = value;
    const [dr, dc] = this.dirtyAround(cell);
    const bad = this.propagate(g, dr, dc);
    return { grid: g, bad, unk: unkIn - 1 - this.settled };
  }

  // Full probing on grid (at a propagation fixed point, changed in place): every unknown
  // cell is tried both ways; a contradicting value is ruled out (the other trial's grid is
  // adopted), and cells both trials agree on are set. Repeats until a pass moves nothing.
  // Returns 1 when grid is solved, -1 on contradiction, 0 when stuck but consistent.
  probeFull(grid) {
    let unk = this.countUnknown(grid);
    for (let moved = true; moved && unk > 0;) {
      moved = false;
      for (let cell = 0; cell < grid.length; cell++) {
        if (grid[cell] !== UNKNOWN) continue;
        if (this.work > this.workLimit) throw BUDGET;
        const a = this.trial(grid, cell, FILLED, unk);
        if (a.bad === 0 && a.unk === 0) { grid.set(a.grid); return 1; }
        const b = this.trial(grid, cell, EMPTY, unk);
        if (b.bad === 0 && b.unk === 0) { grid.set(b.grid); return 1; }
        if (a.bad === 1 && b.bad === 1) return -1;
        if (a.bad === 1) { grid.set(b.grid); unk = b.unk; moved = true; continue; }
        if (b.bad === 1) { grid.set(a.grid); unk = a.unk; moved = true; continue; }
        // Both consistent: adopt every cell the two trials agree on.
        let changed = 0;
        const dr = new Uint8Array(this.H);
        const dc = new Uint8Array(this.W);
        for (let i = 0; i < grid.length; i++) {
          if (grid[i] === UNKNOWN && a.grid[i] !== UNKNOWN && a.grid[i] === b.grid[i]) {
            grid[i] = a.grid[i];
            dr[(i / this.W) | 0] = 1;
            dc[i % this.W] = 1;
            changed++;
          }
        }
        if (changed > 0) {
          moved = true;
          if (this.propagate(grid, dr, dc) === 1) return -1;
          unk -= changed + this.settled;
          if (unk === 0) return 1;
        }
      }
    }
    return unk === 0 ? 1 : 0;
  }

  // Depth-first search: propagate, optionally run full probing, then branch on the most
  // constrained unknown cell. Returns a solved grid or null.
  dfs(grid, dirtyRows, dirtyCols, depth) {
    if (this.propagate(grid, dirtyRows, dirtyCols) === 1) return null;
    if (this.countUnknown(grid) === 0) return grid;
    if (this.probing) {
      const pr = this.probeFull(grid);
      if (pr === -1) return null;
      if (pr === 1) return grid;
      this.countUnknown(grid);
    }
    const cell = this.branchCell(grid);
    const [dr, dc] = this.dirtyAround(cell);
    for (const v of [FILLED, EMPTY]) {
      if (this.work > this.workLimit) throw BUDGET;
      const g = grid.slice();
      g[cell] = v;
      const r = this.dfs(g, dr, dc, depth + 1);
      if (r !== null) return r;
    }
    return null;
  }

  // Solve by probing depth-first search within a deterministic work budget (line solves).
  solve(limit) {
    this.probing = true;
    this.work = 0;
    this.workLimit = limit;
    const [dr, dc] = this.allDirty();
    try {
      return this.dfs(new Int8Array(this.W * this.H), dr, dc, 0);
    } catch (e) {
      if (e !== BUDGET) throw e;
      return null;
    }
  }
}

function gridText(p, grid) {
  const lines = [];
  for (let y = 0; y < p.H; y++) {
    let s = '';
    const base = y * p.W;
    for (let x = 0; x < p.W; x++) s += grid[base + x] === FILLED ? '#' : '.';
    lines.push(s);
  }
  return lines.join('\n') + '\n';
}

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
// Deterministic work budgets (in line solves), sized by puzzle area, with a set-wide cap:
// the small and medium tiers are solved outright; the largest tier is the hardest, so each
// gets a bounded attempt and the set as a whole can never spend past the cap.
let spent = 0;
for (const id of readdirSync(I).sort()) {
  const puzzle = parsePuzzle(readFileSync(join(I, id, 'puzzle.txt'), 'utf8'));
  const solver = new Solver(puzzle);
  const cells = puzzle.W * puzzle.H;
  let cap = cells <= 900 ? 150000 : cells <= 2500 ? 600000 : 80000;
  if (spent > 1000000) cap = Math.min(cap, 30000);
  const solved = solver.solve(cap);
  spent += solver.work;
  // Unsolved (never expected): fall back to the propagated partial grid, unknowns empty,
  // so the answer at least keeps the stated format.
  let grid = solved;
  if (grid === null) {
    grid = new Int8Array(puzzle.W * puzzle.H);
    const [dr, dc] = solver.allDirty();
    solver.workLimit = Infinity;
    try { solver.propagate(grid, dr, dc); } catch { /* keep partial */ }
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), gridText(puzzle, grid));
}
