import type { Outcome, Stage } from './Stage.ts';

function find<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`#${id} がありません`);
  return element as T;
}

/** 画面の文字まわり（DOM） */
export class Hud {
  private readonly status = find('status');
  private readonly hp = find('hp');
  private readonly nests = find('nests');
  private readonly dialog = find('dialog');
  private readonly heading = find('heading');
  private readonly message = find('message');
  private readonly startButton = find<HTMLButtonElement>('start');

  constructor(onStart: () => void) {
    this.startButton.addEventListener('click', onStart);
    this.startButton.focus();
  }

  showPlaying(): void {
    this.dialog.hidden = true;
    this.status.hidden = false;
    this.startButton.blur();
  }

  showResult(outcome: Exclude<Outcome, 'playing'>, stage: Stage, seconds: number): void {
    if (outcome === 'cleared') {
      this.heading.textContent = '草原に平和が戻った';
      this.message.textContent = `すべての巣を壊すまで ${seconds.toFixed(1)} 秒`;
    } else {
      this.heading.textContent = '力尽きた…';
      this.message.textContent = `残りの巣は ${stage.nestsLeft} つ`;
    }
    this.startButton.textContent = 'もう一度';
    this.dialog.hidden = false;
    this.startButton.focus();
  }

  update(stage: Stage): void {
    const { hp, maxHp } = stage.player;
    this.setText(this.hp, '♥'.repeat(hp) + '♡'.repeat(maxHp - hp));
    this.hp.setAttribute('aria-label', `体力 ${hp} / ${maxHp}`);
    this.setText(this.nests, `巣 あと ${stage.nestsLeft}`);
  }

  private setText(element: HTMLElement, text: string): void {
    if (element.textContent !== text) element.textContent = text;
  }
}
