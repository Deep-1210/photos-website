import { shuffled } from './shared.js';

export const PUZZLE_BEST_KEY = 'memories:puzzle:best';
export const PUZZLE_SIZES = [3, 4, 5];
export const bestKey = (mode, size) => `${mode}-${size}`;

/** order[position] = tile number; solved when every tile is at its own position. */
export const solvedOrder = (size) => Array.from({ length: size * size }, (_, index) => index);
export const isSolved = (order) => order.every((tile, position) => tile === position);

const neighbours = (position, size) => {
  const row = Math.floor(position / size);
  const col = position % size;
  const result = [];
  if (row > 0) result.push(position - size);
  if (row < size - 1) result.push(position + size);
  if (col > 0) result.push(position - 1);
  if (col < size - 1) result.push(position + 1);
  return result;
};

/**
 * Sliding puzzle: the last tile (size² − 1) is the gap. Shuffled by random legal moves from the
 * solved state, so it can always be solved.
 */
export function shuffleSliding(size, random = Math.random) {
  const order = solvedOrder(size);
  const blank = size * size - 1;
  let gap = blank;
  let previous = -1;
  const steps = size * size * 25;
  for (let i = 0; i < steps || isSolved(order) || manhattan(order, size) < size * 2; i += 1) {
    const options = neighbours(gap, size).filter((position) => position !== previous);
    const next = options[Math.floor(random() * options.length)];
    order[gap] = order[next];
    order[next] = blank;
    previous = gap;
    gap = next;
    if (i > steps * 4) break; // safety
  }
  return order;
}

/** Sum of each tile's distance from home (the gap excluded). */
function manhattan(order, size) {
  let total = 0;
  const blank = size * size - 1;
  order.forEach((tile, position) => {
    if (tile === blank) return;
    total += Math.abs(Math.floor(tile / size) - Math.floor(position / size)) + Math.abs((tile % size) - (position % size));
  });
  return total;
}

/** Swap puzzle: any arrangement works; make sure most tiles start out of place. */
export function shuffleSwap(size, random = Math.random) {
  const total = size * size;
  let order = solvedOrder(size);
  for (let attempt = 0; attempt < 20; attempt += 1) {
    order = shuffled(solvedOrder(size), random);
    const inPlace = order.filter((tile, position) => tile === position).length;
    if (inPlace <= Math.max(1, Math.floor(total / 8))) break;
  }
  return order;
}

/**
 * Slide toward the gap: the tile at `position` (and any between it and the gap, in the same row
 * or column) moves one step. Returns { order, moved } — moved = tiles that moved (0 if not possible).
 */
export function slide(order, size, position) {
  const blank = size * size - 1;
  const gap = order.indexOf(blank);
  if (position === gap || position < 0 || position >= order.length) return { order, moved: 0 };
  const sameRow = Math.floor(position / size) === Math.floor(gap / size);
  const sameCol = position % size === gap % size;
  if (!sameRow && !sameCol) return { order, moved: 0 };
  const step = sameRow ? (position > gap ? 1 : -1) : position > gap ? size : -size;
  const next = [...order];
  let current = gap;
  let moved = 0;
  while (current !== position) {
    next[current] = next[current + step];
    current += step;
    moved += 1;
  }
  next[position] = blank;
  return { order: next, moved };
}

/** Arrow key → which tile slides into the gap (the one on the opposite side of the arrow). */
export function tileForArrow(order, size, key) {
  const gap = order.indexOf(size * size - 1);
  const row = Math.floor(gap / size);
  const col = gap % size;
  switch (key) {
    case 'ArrowLeft':
      return col < size - 1 ? gap + 1 : -1;
    case 'ArrowRight':
      return col > 0 ? gap - 1 : -1;
    case 'ArrowUp':
      return row < size - 1 ? gap + size : -1;
    case 'ArrowDown':
      return row > 0 ? gap - size : -1;
    default:
      return -1;
  }
}

export function swap(order, a, b) {
  const next = [...order];
  [next[a], next[b]] = [next[b], next[a]];
  return next;
}
