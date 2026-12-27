import { Game } from './Game.ts';
import './style.css';

const canvas = document.querySelector('canvas');
if (!canvas) throw new Error('canvas がありません');
new Game(canvas).run();
