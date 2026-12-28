import { hashSeed } from '../core/random.ts';

/** 入力されたシード（数字でも文字列でもよい）→ 内部の 32bit シード */
export function parseSeed(text: string): number {
  return hashSeed('world', text.trim());
}

export function randomSeedText(): string {
  return String(Math.floor(Math.random() * 1e10));
}
