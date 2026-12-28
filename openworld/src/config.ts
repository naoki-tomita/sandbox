/** ゲーム全体の定数。調整値はここに集約する。 */
export const CONFIG = {
  /** 固定ステップ (秒) */
  fixedDt: 1 / 60,

  chunk: {
    /** 詳細メッシュを置く半径（チャンク数） */
    renderRadius: 6,
    /** 当たり判定を置く半径（チャンク数）。プレイヤーの周囲だけ */
    physicsRadius: 1,
    /** 1 フレームで場面に加えるタイル（詳細・遠景・配置物の区画）の上限 */
    loadsPerFrame: 4,
    /** 遠景のタイルの一辺と頂点の間隔 (m)、読み込む距離 (m)。霧の果て (fog.far) まで覆う */
    farTile: 512,
    farStep: 16,
    farRadius: 2800,
    /** 配置物（木・家など）をまとめる区画の大きさ（チャンク数）と、読み込む距離 (m) */
    objectChunks: 4,
    objectRadius: 1200,
  },

  player: {
    radius: 0.4,
    /** カプセルの円筒部の半分の高さ。全高 = 2 * (halfHeight + radius) */
    halfHeight: 0.5,
    walkSpeed: 6,
    sprintSpeed: 11,
    swimSpeed: 3.5,
    jumpSpeed: 9,
    gravity: 24,
    groundAccel: 14,
    airAccel: 3,
    maxSlopeDeg: 50,
    stepHeight: 0.5,
  },

  horse: {
    /** 当たり判定のカプセル（縦置き）。馬の胴の長さは覆いきれないので少し太め */
    radius: 0.62,
    halfHeight: 0.5,
    /** 歩法ごとの目標速度 (m/s)。W で速歩、Shift で襲歩 */
    walkSpeed: 2.2,
    trotSpeed: 7,
    gallopSpeed: 15.5,
    /** 加速・減速 (m/s²) */
    accel: 5,
    brake: 11,
    /** 旋回の速さ (rad/s)。遅いとき / 襲歩のとき */
    turnSlow: 2.6,
    turnFast: 1.3,
    jumpSpeed: 8.5,
    gravity: 24,
    maxSlopeDeg: 40,
    stepHeight: 0.6,
    /** これより深い水には入らない (m) */
    maxWadeDepth: 0.9,
    /** 乗り降りできる距離 (m) */
    mountRange: 3,
    /** 指笛が届く距離 (m) */
    whistleRange: 600,
  },

  camera: {
    fov: 60,
    far: 6000,
    distance: 7,
    minDistance: 2.5,
    maxDistance: 25,
    minPitch: -0.35,
    maxPitch: 1.3,
    sensitivity: 0.0025,
    targetHeight: 1.6,
  },

  freeCamera: { speed: 40, fastMultiplier: 5 },

  time: {
    /** ゲーム内 1 日の長さ（実時間の秒） */
    dayLength: 720,
    startHour: 9,
  },

  grass: {
    /** 草の本数（プレイヤー周辺に常にこの数を描く） */
    count: 60000,
    /** 草を描く半径 (m) */
    radius: 32,
  },

  fog: { near: 300, far: 2400 },
  shadow: { size: 2048, extent: 70 },
} as const;
