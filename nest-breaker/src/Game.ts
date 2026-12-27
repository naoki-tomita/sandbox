import { Vec } from './core/Vec.ts';
import { Hud } from './Hud.ts';
import { Input } from './Input.ts';
import { Meadow } from './Meadow.ts';
import { Stage } from './Stage.ts';

const STEP = 1 / 60;
/** 画面の短いほうの辺に映る、世界の長さ */
const VIEW_SPAN = 560;
/** 決着の瞬間を見せてから結果を出すまでの秒数 */
const RESULT_DELAY = 0.9;

/** 時計とカメラと画面の係。キャラの動きには関わらない */
export class Game {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly input: Input;
  private readonly hud: Hud;
  private stage: Stage;
  private meadow: Meadow;
  private phase: 'title' | 'playing' | 'result' = 'title';
  private playedSeconds = 0;
  private sinceDecided = 0;
  private lastTime = 0;
  private unspent = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D が使えません');
    this.ctx = ctx;
    this.input = new Input(canvas);
    this.hud = new Hud(() => this.start());
    this.stage = new Stage(this.input);
    this.meadow = new Meadow(this.stage.world);
  }

  run(): void {
    requestAnimationFrame((now) => {
      this.lastTime = now;
      this.frame(now);
    });
  }

  private start(): void {
    this.input.reset();
    this.stage = new Stage(this.input);
    this.meadow = new Meadow(this.stage.world);
    this.phase = 'playing';
    this.playedSeconds = 0;
    this.sinceDecided = 0;
    this.hud.showPlaying();
  }

  private readonly frame = (now: number): void => {
    // 別のタブから戻ったときに、一気に進まないようにする
    this.unspent += Math.min((now - this.lastTime) / 1000, 0.1);
    this.lastTime = now;
    while (this.unspent >= STEP) {
      this.unspent -= STEP;
      this.step();
    }
    this.render();
    requestAnimationFrame(this.frame);
  };

  private step(): void {
    if (this.phase === 'title') return;
    this.stage.world.tick(STEP);
    if (this.phase === 'result') return;

    const outcome = this.stage.outcome;
    if (outcome === 'playing') {
      this.playedSeconds += STEP;
      return;
    }
    this.sinceDecided += STEP;
    if (this.sinceDecided >= RESULT_DELAY) {
      this.phase = 'result';
      this.hud.showResult(outcome, this.stage, this.playedSeconds);
    }
  }

  private render(): void {
    const { canvas, ctx, stage } = this;
    const ratio = window.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }

    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = '#2f4d45';
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    const zoom = Math.min(width, height) / VIEW_SPAN;
    const camera = this.cameraCenter(width / zoom, height / zoom);
    ctx.translate(width / 2, height / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-camera.x, -camera.y);
    this.meadow.render(ctx);
    stage.world.render(ctx);
    ctx.restore();

    this.renderStick();
    this.hud.update(stage);
  }

  /** プレイヤーを追いかける。ただし地面の外はなるべく映さない */
  private cameraCenter(viewWidth: number, viewHeight: number): Vec {
    const { world, player } = this.stage;
    const margin = 40;
    const follow = (target: number, view: number, size: number) => {
      const min = view / 2 - margin;
      const max = size - view / 2 + margin;
      return min > max ? size / 2 : Math.min(Math.max(target, min), max);
    };
    return new Vec(
      follow(player.position.x, viewWidth, world.width),
      follow(player.position.y, viewHeight, world.height),
    );
  }

  private renderStick(): void {
    const stick = this.input.stick;
    if (!stick || this.phase !== 'playing') return;
    const { ctx } = this;
    ctx.fillStyle = 'rgba(246, 236, 212, 0.2)';
    ctx.beginPath();
    ctx.arc(stick.origin.x, stick.origin.y, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(246, 236, 212, 0.65)';
    ctx.beginPath();
    ctx.arc(stick.origin.x + stick.tilt.x * 44, stick.origin.y + stick.tilt.y * 44, 22, 0, Math.PI * 2);
    ctx.fill();
  }
}
