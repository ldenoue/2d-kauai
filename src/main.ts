import Phaser from 'phaser';
import './style.css';

const GAME_WIDTH = 960;
const GAME_HEIGHT = 540;
const WORLD_WIDTH = 5016;
const GROUND_Y = 462;
const SOLID_SEGMENTS: Array<[number, number]> = [
  [0, 390],
  [550, 1280],
  [1720, 2290],
  [2490, 3260],
  [3440, 4230],
  [4390, WORLD_WIDTH],
];

type ParallaxLayer = {
  sprite: Phaser.GameObjects.TileSprite;
  factor: number;
};

type TouchState = {
  left: boolean;
  right: boolean;
  jump: boolean;
  jumpPressed: boolean;
};

type ArcadeCollisionObject =
  | Phaser.Types.Physics.Arcade.GameObjectWithBody
  | Phaser.Physics.Arcade.Body
  | Phaser.Physics.Arcade.StaticBody
  | Phaser.Tilemaps.Tile;

const touch: TouchState = {
  left: false,
  right: false,
  jump: false,
  jumpPressed: false,
};

function bindHoldButton(id: string, key: 'left' | 'right' | 'jump'): void {
  const button = document.querySelector<HTMLButtonElement>(`#${id}`);
  if (!button) return;

  const press = (event: PointerEvent): void => {
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    if (key === 'jump' && !touch.jump) touch.jumpPressed = true;
    touch[key] = true;
    button.classList.add('active');
  };

  const release = (event: PointerEvent): void => {
    event.preventDefault();
    touch[key] = false;
    button.classList.remove('active');
  };

  button.addEventListener('pointerdown', press);
  button.addEventListener('pointerup', release);
  button.addEventListener('pointercancel', release);
  button.addEventListener('lostpointercapture', release);
}

bindHoldButton('move-left', 'left');
bindHoldButton('move-right', 'right');
bindHoldButton('jump', 'jump');

class GameScene extends Phaser.Scene {
  private player!: Phaser.Physics.Arcade.Sprite;
  private ground!: Phaser.Physics.Arcade.StaticGroup;
  private platforms!: Phaser.Physics.Arcade.StaticGroup;
  private obstacles!: Phaser.Physics.Arcade.StaticGroup;
  private collectibles!: Phaser.Physics.Arcade.Group;
  private birds!: Phaser.Physics.Arcade.Group;
  private coconuts!: Phaser.Physics.Arcade.Group;
  private raindrops!: Phaser.Physics.Arcade.Group;
  private waterHazards!: Phaser.Physics.Arcade.StaticGroup;
  private flyingBirds!: Phaser.Physics.Arcade.Group;
  private palmCrowns = new Map<number, Phaser.GameObjects.Image>();
  private chickAmbience?: Phaser.Sound.BaseSound;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd!: Record<'left' | 'right' | 'up', Phaser.Input.Keyboard.Key>;
  private jumpKey!: Phaser.Input.Keyboard.Key;
  private restartKey!: Phaser.Input.Keyboard.Key;
  private parallax: ParallaxLayer[] = [];
  private scoreText!: Phaser.GameObjects.Text;
  private litterText!: Phaser.GameObjects.Text;
  private livesText!: Phaser.GameObjects.Text;
  private messageText!: Phaser.GameObjects.Text;
  private progressBar!: Phaser.GameObjects.Rectangle;
  private score = 0;
  private litterCollected = 0;
  private totalLitter = 0;
  private lives = 3;
  private respawnX = 160;
  private lastCheckpoint = 0;
  private started = false;
  private ended = false;
  private invulnerable = false;
  private canCoyoteJumpUntil = 0;
  private jumpBufferedUntil = 0;
  private jumpInProgress = false;
  private wasPlayerAirborne = false;
  private startOverlay!: Phaser.GameObjects.Container;

  constructor() {
    super('game');
  }

  preload(): void {
    this.load.spritesheet('giulia', 'assets/characters/giulia-character-sheet.png', {
      frameWidth: 362,
      frameHeight: 362,
    });
    this.load.spritesheet('props', 'assets/world/jungle-terrain-props.png', {
      frameWidth: 362,
      frameHeight: 362,
    });
    this.load.image('ground-left', 'assets/world/ground-left.png');
    this.load.image('ground-middle', 'assets/world/ground-middle.png');
    this.load.image('ground-right', 'assets/world/ground-right.png');
    this.load.image('palm-tree', 'assets/world/palm-tree.png');
    this.load.image('palm-tree-base', 'assets/world/palm-tree-base.png');
    this.load.image('palm-tree-crown', 'assets/world/palm-tree-crown.png');
    this.load.image('objects', 'assets/world/collectibles-animals-coconuts.png');
    this.load.image('raindrops', 'assets/world/giant_raindrops_sheet.png');
    this.load.image('chicks', 'assets/world/chicks-sheet.png');
    this.load.image('hatching-egg', 'assets/world/hatching-egg-sheet.png');
    this.load.image('water-fill', 'assets/world/water-fill.png');
    this.load.image('flying-i-iwi', 'assets/world/flying-i-iwi.png');
    this.load.audio('rooster-call', 'assets/audio/rooster.mp3');
    this.load.audio('jump-sound', 'assets/audio/jump.mp3');
    this.load.audio('land-sound', 'assets/audio/land.mp3');
    this.load.audio('chick-ambience', 'assets/audio/chick.mp3');
    this.load.audio('bird-collect', 'assets/audio/cricket.mp3');
    this.load.audio('litter-collect', 'assets/audio/collect.mp3');
    this.load.image('sky', 'assets/parallax/parallax_sky.png');
    this.load.image('mountains', 'assets/parallax/parallax_mountains.png');
    this.load.image('forest', 'assets/parallax/parallax_forest.png');
    this.load.image('near-foliage', 'assets/parallax/parallax_near_foliage.png');
  }

  create(): void {
    this.resetRunState();
    this.registerObjectFrames();
    this.createAnimations();
    this.createParallax();
    this.createWorld();
    this.createWaterHazards();
    this.createPlayer();
    this.createCollectibles();
    this.createBirds();
    this.createFlyingBirds();
    this.chickAmbience = this.sound.add('chick-ambience', { loop: true, volume: 0.2 });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.chickAmbience?.destroy());
    this.createCoconutHazards();
    this.createRainHazards();
    this.createGoal();
    this.createHud();
    this.createInput();
    this.createStartOverlay();

    this.physics.world.setBounds(0, 0, WORLD_WIDTH, GAME_HEIGHT + 180);
    this.cameras.main
      .setBounds(0, 0, WORLD_WIDTH, GAME_HEIGHT)
      .startFollow(this.player, true, 0.1, 0.1, -120, 0)
      .setDeadzone(250, 100);

    this.physics.add.collider(this.player, this.ground);
    this.physics.add.collider(this.player, this.platforms, undefined, this.canLandOnPlatform, this);
    this.physics.add.collider(this.player, this.obstacles);
    this.physics.add.overlap(this.player, this.collectibles, this.collectLitter, undefined, this);
    this.physics.add.overlap(this.player, this.birds, this.touchBird, undefined, this);
    this.physics.add.overlap(this.player, this.flyingBirds, this.touchFlyingBird, undefined, this);
    this.physics.add.overlap(this.player, this.coconuts, this.hitByCoconut, undefined, this);
    this.physics.add.overlap(this.player, this.raindrops, this.hitByRaindrop, undefined, this);
    this.physics.add.overlap(this.player, this.waterHazards, this.hitWater, undefined, this);
    this.physics.add.collider(this.coconuts, this.ground, this.crackCoconut, undefined, this);
    this.physics.add.collider(this.coconuts, this.obstacles, this.crackCoconut, undefined, this);
    this.physics.add.collider(this.raindrops, this.ground, this.splashRaindrop, undefined, this);
    this.physics.add.collider(this.raindrops, this.platforms, this.splashRaindrop, undefined, this);
    this.physics.add.collider(this.raindrops, this.obstacles, this.splashRaindrop, undefined, this);
  }

  private resetRunState(): void {
    this.physics.resume();
    this.score = 0;
    this.litterCollected = 0;
    this.totalLitter = 0;
    this.lives = 3;
    this.respawnX = 160;
    this.lastCheckpoint = 0;
    this.started = false;
    this.ended = false;
    this.invulnerable = false;
    this.canCoyoteJumpUntil = 0;
    this.jumpBufferedUntil = 0;
    this.jumpInProgress = false;
    this.wasPlayerAirborne = false;
    this.parallax = [];
    this.palmCrowns = new Map();
    touch.left = false;
    touch.right = false;
    touch.jump = false;
    touch.jumpPressed = false;
  }

  update(time: number): void {
    this.updateParallax();
    this.updateBirds();
    this.updateChickAmbience();
    this.updateCoconuts();
    this.updateRaindrops();
    this.updateProgress();

    if (!this.started || this.ended) {
      this.player.setVelocityX(0);
      return;
    }

    this.handleMovement(time);
    this.updatePlayerAnimation();
    this.updateCheckpoints();

    if (this.player.y > GAME_HEIGHT + 85) this.loseLife('Watch your step!');
  }

  private registerObjectFrames(): void {
    const texture = this.textures.get('objects');
    const names = [
      ['bottle', 'bottle-tilted', 'paper-crumpled', 'paper-folded', 'sparkle'],
      ['rooster-idle', 'rooster-step', 'rooster-peck', 'hen-idle', 'hen-step'],
      ['coconut-attached', 'coconut-drop', 'coconut-fall-a', 'coconut-fall-b', 'coconut-cracked'],
    ];
    const rows = [
      { y: 0, height: 324 },
      { y: 324, height: 323 },
      { y: 647, height: 324 },
    ];

    rows.forEach((row, rowIndex) => {
      names[rowIndex].forEach((name, column) => {
        if (!texture.has(name)) texture.add(name, 0, column * 324, row.y, 324, row.height);
      });
    });

    const rainTexture = this.textures.get('raindrops');
    const rainFrames = [
      [0, 0, 443, 443], [443, 0, 444, 443], [887, 0, 443, 443], [1330, 0, 444, 443],
      [0, 443, 443, 444], [443, 443, 444, 444], [887, 443, 443, 444], [1330, 443, 444, 444],
    ];
    rainFrames.forEach(([x, y, width, height], index) => {
      const name = `rain-${index}`;
      if (!rainTexture.has(name)) rainTexture.add(name, 0, x, y, width, height);
    });

    const chickTexture = this.textures.get('chicks');
    rainFrames.forEach(([x, y, width, height], index) => {
      const name = `chick-${index}`;
      if (!chickTexture.has(name)) chickTexture.add(name, 0, x, y, width, height);
    });

    const eggTexture = this.textures.get('hatching-egg');
    rainFrames.forEach(([x, y, width, height], index) => {
      const name = `egg-${index}`;
      if (!eggTexture.has(name)) eggTexture.add(name, 0, x, y, width, height);
    });

    const iiwiTexture = this.textures.get('flying-i-iwi');
    rainFrames.forEach(([x, y, width, height], index) => {
      const name = `iiwi-${index}`;
      if (!iiwiTexture.has(name)) iiwiTexture.add(name, 0, x, y, width, height);
    });
  }

  private createAnimations(): void {
    // Animations are global and survive a Scene restart.
    if (this.anims.exists('giulia-idle')) return;
    this.anims.create({
      key: 'giulia-idle',
      frames: [{ key: 'giulia', frame: 0 }, { key: 'giulia', frame: 0 }, { key: 'giulia', frame: 1 }],
      frameRate: 1.5,
      repeat: -1,
    });
    this.anims.create({
      key: 'giulia-run',
      frames: this.anims.generateFrameNumbers('giulia', { start: 4, end: 7 }),
      frameRate: 11,
      repeat: -1,
    });
    this.anims.create({
      key: 'rooster-walk',
      frames: [
        { key: 'objects', frame: 'rooster-idle' },
        { key: 'objects', frame: 'rooster-step' },
        { key: 'objects', frame: 'rooster-idle' },
        { key: 'objects', frame: 'rooster-peck' },
      ],
      frameRate: 4,
      repeat: -1,
    });
    this.anims.create({
      key: 'hen-walk',
      frames: [
        { key: 'objects', frame: 'hen-idle' },
        { key: 'objects', frame: 'hen-step' },
      ],
      frameRate: 4,
      repeat: -1,
    });
    this.anims.create({
      key: 'coconut-fall',
      frames: [
        { key: 'objects', frame: 'coconut-fall-a' },
        { key: 'objects', frame: 'coconut-fall-b' },
      ],
      frameRate: 7,
      repeat: -1,
    });
    this.anims.create({
      key: 'rain-fall',
      frames: [0, 1, 2, 3, 4, 5].map((index) => ({ key: 'raindrops', frame: `rain-${index}` })),
      frameRate: 9,
      repeat: -1,
    });
    this.anims.create({
      key: 'rain-splash',
      frames: [6, 7].map((index) => ({ key: 'raindrops', frame: `rain-${index}` })),
      frameRate: 8,
      repeat: 0,
    });
    this.anims.create({
      key: 'chick-walk',
      frames: [4, 5, 6, 7].map((index) => ({ key: 'chicks', frame: `chick-${index}` })),
      frameRate: 7,
      repeat: -1,
    });
    this.anims.create({
      key: 'egg-hatch',
      frames: [0, 1, 0, 1, 2, 3, 4, 5, 6, 7].map((index) => ({
        key: 'hatching-egg',
        frame: `egg-${index}`,
      })),
      frameRate: 2.4,
      repeat: 0,
    });
    this.anims.create({
      key: 'iiwi-fly',
      frames: [0, 1, 2, 3, 4, 5, 6, 7].map((index) => ({
        key: 'flying-i-iwi',
        frame: `iiwi-${index}`,
      })),
      frameRate: 10,
      repeat: -1,
    });
  }

  private createParallax(): void {
    const scale = GAME_HEIGHT / 941;
    const specs: Array<[string, number, number]> = [
      ['sky', 0.08, -40],
      ['mountains', 0.22, -30],
      ['forest', 0.5, -20],
    ];

    specs.forEach(([key, factor, depth]) => {
      const sprite = this.add
        .tileSprite(0, 0, GAME_WIDTH, GAME_HEIGHT, key)
        .setOrigin(0)
        .setScrollFactor(0)
        .setDepth(depth);
      sprite.tileScaleX = scale;
      sprite.tileScaleY = scale;
      this.parallax.push({ sprite, factor });
    });
  }

  private createWorld(): void {
    const groundScale = 0.55;
    const leftWidth = 296 * groundScale;
    const rightWidth = 303 * groundScale;
    const groundHeight = 362 * groundScale;
    const seamOverlap = 2;
    SOLID_SEGMENTS.forEach(([start, end]) => {
      const middleStart = start + leftWidth;
      const middleSpan = end - start - leftWidth - rightWidth;
      const middle = this.add
        .tileSprite(
          middleStart - seamOverlap,
          GROUND_Y - 61,
          middleSpan + seamOverlap * 2,
          groundHeight,
          'ground-middle',
        )
        .setOrigin(0, 0)
        .setDepth(0.9);
      middle.tileScaleX = groundScale;
      middle.tileScaleY = groundScale;

      // The two caps render over the tiled strip by two pixels, hiding both
      // fractional-scale cracks and any clipped repeat edge.
      this.add.image(start, GROUND_Y - 61, 'ground-left').setOrigin(0, 0).setScale(groundScale).setDepth(1);
      this.add.image(end - rightWidth, GROUND_Y - 61, 'ground-right').setOrigin(0, 0).setScale(groundScale).setDepth(1);
    });

    this.ground = this.physics.add.staticGroup();
    SOLID_SEGMENTS.forEach(([start, end]) => {
      const floor = this.add.rectangle((start + end) / 2, GROUND_Y + 70, end - start, 140, 0x000000, 0);
      this.ground.add(floor);
    });
    this.platforms = this.physics.add.staticGroup();
    this.obstacles = this.physics.add.staticGroup();

    // The widest hole uses a volcanic rock as a deliberate stepping stone.
    // Its two shorter jumps are safer than attempting the entire 440 px gap.
    this.add.image(1500, GROUND_Y - 41, 'props', 5).setScale(0.4).setDepth(9);
    this.addStaticCollider(1500, GROUND_Y - 41, 108, 76);

    const platformSpecs: Array<[number, number, -1 | 1]> = [
      [760, 320, 1],
      [2600, 320, 1],
      [3050, 285, 1],
      [3650, 320, -1],
      [4620, 290, 1],
    ];
    platformSpecs.forEach(([x, y, stepSide]) => {
      this.add.image(x, y, 'props', 3).setScale(0.42).setDepth(8);
      // The walkable grass line is 15 px above the scaled image center.
      this.addPlatformCollider(x, y - 3, 128, 24);

      // A rock overlaps the platform edge slightly, creating a readable
      // two-step route from the ground to every elevated island.
      const stepX = x + stepSide * 100;
      this.add.image(stepX, GROUND_Y - 39, 'props', 5).setScale(0.32).setDepth(9);
      this.addStaticCollider(stepX, GROUND_Y - 39, 88, 66);
    });

    // Ground obstacles stay in the clear middle zones of the repeating foreground art.
    const logs = [3850, 4890];
    logs.forEach((x) => {
      this.add.image(x, GROUND_Y - 38, 'props', 4).setScale(0.38).setDepth(9);
      // Match the solid top to the moss-covered trunk, not its transparent cell padding.
      this.addStaticCollider(x, GROUND_Y - 22, 123, 44);
    });

    const rocks = [4000];
    rocks.forEach((x) => {
      this.add.image(x, GROUND_Y - 39, 'props', 5).setScale(0.32).setDepth(9);
      this.addStaticCollider(x, GROUND_Y - 39, 88, 66);
    });

    // Keep the full root width inside solid terrain, not merely the tree centre.
    [650, 2100, 2690, 3950].forEach((x) => this.createPalm(x));

    [940, 1930, 3020, 4140].forEach((x, index) => {
      this.add.image(x, GROUND_Y - 32, 'props', index % 2 === 0 ? 6 : 7).setScale(0.34).setDepth(7);
    });
  }

  private addStaticCollider(x: number, y: number, width: number, height: number): void {
    const collider = this.add.rectangle(x, y, width, height, 0x000000, 0);
    this.obstacles.add(collider);
  }

  private addPlatformCollider(x: number, y: number, width: number, height: number): void {
    const collider = this.add.rectangle(x, y, width, height, 0x000000, 0);
    this.platforms.add(collider);
  }

  private canLandOnPlatform(
    playerObject: ArcadeCollisionObject,
    platformObject: ArcadeCollisionObject,
  ): boolean {
    const playerBody = (playerObject as Phaser.Physics.Arcade.Sprite).body as Phaser.Physics.Arcade.Body;
    const platformBody = (platformObject as Phaser.GameObjects.Rectangle).body as Phaser.Physics.Arcade.StaticBody;

    // Ignore the underside and sides while rising. A small tolerance prevents
    // fast downward movement from stepping through the platform top.
    return playerBody.velocity.y >= 0 && playerBody.bottom <= platformBody.top + 22;
  }

  private createPalm(x: number): void {
    const scale = 0.205;
    const crownJoinY = GROUND_Y + 3 - 765 * scale;
    this.add
      .image(x, crownJoinY, 'palm-tree-base')
      .setOrigin(0.5, 0)
      .setScale(scale)
      .setDepth(7);
    const crown = this.add
      .image(x, crownJoinY, 'palm-tree-crown')
      .setOrigin(0.5, 1)
      .setScale(scale)
      .setDepth(7);
    this.palmCrowns.set(x, crown);
  }

  private createWaterHazards(): void {
    this.waterHazards = this.physics.add.staticGroup();
    const waterGaps: Array<[number, number]> = [
      [390, 550],
      [3260, 3440],
    ];
    const textureSize = 1254;
    const sourceSurfaceY = 190;

    waterGaps.forEach(([start, end], index) => {
      const width = end - start;
      const bankOverlap = 12;
      const visualWidth = width + bankOverlap * 2;
      const scale = visualWidth / textureSize;
      const water = this.add
        .image(start - bankOverlap, GROUND_Y - sourceSurfaceY * scale, 'water-fill')
        .setOrigin(0, 0)
        .setScale(scale)
        .setDepth(0.5);
      this.tweens.add({
        targets: water,
        y: water.y + 2,
        duration: 900 + index * 170,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.inOut',
      });

      const hazard = this.add.rectangle((start + end) / 2, GROUND_Y + 55, width - 8, 100, 0x000000, 0);
      this.waterHazards.add(hazard);
    });
  }

  private createPlayer(): void {
    this.player = this.physics.add.sprite(160, GROUND_Y - 90, 'giulia', 0);
    this.player.setScale(0.45).setDepth(20).setCollideWorldBounds(true);
    this.player.setMaxVelocity(430, 900).setDragX(1500);
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    // The body bottom matches the idle frame's sandal line so she rests on, not inside, the grass.
    body.setSize(112, 264).setOffset(126, 76);
    this.player.play('giulia-idle');
  }

  private createCollectibles(): void {
    this.collectibles = this.physics.add.group({ allowGravity: false, immovable: true });
    const specs: Array<[number, number, string]> = [
      [330, 395, 'bottle'], [760, 285, 'paper-crumpled'], [1040, 395, 'paper-folded'],
      [1500, 340, 'bottle-tilted'], [1800, 395, 'paper-crumpled'], [2600, 250, 'bottle'],
      [2260, 395, 'paper-folded'], [3050, 215, 'bottle-tilted'], [2740, 395, 'paper-crumpled'],
      [3650, 250, 'paper-folded'], [4100, 395, 'bottle'], [4620, 220, 'paper-crumpled'],
      [4720, 350, 'bottle-tilted'],
    ];
    this.totalLitter = specs.length;

    specs.forEach(([x, y, frame], index) => {
      const item = this.physics.add.sprite(x, y, 'objects', frame).setScale(0.19).setDepth(15);
      const body = item.body as Phaser.Physics.Arcade.Body;
      body.setAllowGravity(false).setSize(190, 210, true);
      item.setData('platformPickup', y < 350);
      this.collectibles.add(item);
      this.tweens.add({
        targets: item,
        y: y - 9,
        duration: 900 + (index % 4) * 120,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.inOut',
      });
    });
  }

  private createBirds(): void {
    this.birds = this.physics.add.group({ allowGravity: false });
    const specs: Array<[number, 'rooster' | 'hen', number, number]> = [
      [1080, 'rooster', 1000, 1180],
      [1930, 'hen', 1860, 2020],
      [2900, 'rooster', 2820, 2980],
      [4500, 'hen', 4420, 4560],
    ];

    specs.forEach(([x, kind, minX, maxX]) => {
      // Each frame has different transparent padding below the bird. These
      // offsets place the visible feet directly on the grass at GROUND_Y.
      const birdY = kind === 'rooster' ? GROUND_Y - 34 : GROUND_Y - 28;
      const bird = this.physics.add
        .sprite(x, birdY, 'objects', kind === 'rooster' ? 'rooster-idle' : 'hen-idle')
        .setScale(kind === 'rooster' ? 0.27 : 0.24)
        .setDepth(16)
        .setVelocityX(34);
      const body = bird.body as Phaser.Physics.Arcade.Body;
      body.setAllowGravity(false).setSize(185, 150, true);
      bird.setData({
        minX,
        maxX,
        kind,
        claimed: false,
        direction: 1,
        called: false,
        eggLaid: false,
        eggs: [],
      });
      bird.play(kind === 'rooster' ? 'rooster-walk' : 'hen-walk');
      if (kind === 'hen') {
        const chicks = [0, 1, 2].map((chickIndex) =>
          this.createChick(x - 48 - chickIndex * 29, chickIndex),
        );
        bird.setData('chicks', chicks);
      }
      this.birds.add(bird);
    });
  }

  private createFlyingBirds(): void {
    this.flyingBirds = this.physics.add.group({ allowGravity: false });
    const scheduleFlyover = (): void => {
      this.time.delayedCall(Phaser.Math.Between(4800, 9000), () => {
        if (this.started && !this.ended) {
          const direction = Phaser.Math.Between(0, 1) === 0 ? -1 : 1;
          const birdCount = Phaser.Math.Between(1, 2);
          const baseY = Phaser.Math.Between(95, 245);
          for (let index = 0; index < birdCount; index += 1) {
            this.time.delayedCall(index * Phaser.Math.Between(240, 380), () => {
              if (this.started && !this.ended) this.spawnFlyingIiwi(direction, baseY + index * 24);
            });
          }
        }
        scheduleFlyover();
      });
    };
    scheduleFlyover();
  }

  private spawnFlyingIiwi(direction: -1 | 1, startY: number): void {
    const viewLeft = this.cameras.main.scrollX;
    const startX = direction > 0 ? viewLeft - 100 : viewLeft + GAME_WIDTH + 100;
    const endX = direction > 0 ? viewLeft + GAME_WIDTH + 100 : viewLeft - 100;
    const endY = Phaser.Math.Clamp(startY + Phaser.Math.Between(-75, 75), 75, 295);
    const curve = new Phaser.Curves.CubicBezier(
      new Phaser.Math.Vector2(startX, startY),
      new Phaser.Math.Vector2(
        Phaser.Math.Linear(startX, endX, 0.32),
        Phaser.Math.Clamp(startY + Phaser.Math.Between(-105, 75), 65, 305),
      ),
      new Phaser.Math.Vector2(
        Phaser.Math.Linear(startX, endX, 0.68),
        Phaser.Math.Clamp(endY + Phaser.Math.Between(-75, 105), 65, 305),
      ),
      new Phaser.Math.Vector2(endX, endY),
    );
    const bird = this.physics.add
      .sprite(startX, startY, 'flying-i-iwi', 'iiwi-0')
      .setScale(0.16)
      .setDepth(4)
      .setFlipX(direction < 0)
      .play('iiwi-fly');
    (bird.body as Phaser.Physics.Arcade.Body).setAllowGravity(false).setSize(250, 180, true);
    bird.setData('claimed', false);
    this.flyingBirds.add(bird);

    const progress = { t: 0 };
    const point = new Phaser.Math.Vector2();
    const flightTween = this.tweens.add({
      targets: progress,
      t: 1,
      duration: Phaser.Math.Between(6800, 9200),
      ease: 'Sine.inOut',
      onUpdate: () => {
        if (!bird.active) return;
        curve.getPoint(progress.t, point);
        const tangent = curve.getTangent(progress.t);
        const slope = Math.atan2(tangent.y, Math.abs(tangent.x));
        bird.setPosition(point.x, point.y).setRotation(Phaser.Math.Clamp(slope * 0.45, -0.18, 0.18));
      },
      onComplete: () => bird.destroy(),
    });
    bird.setData('flightTween', flightTween);
  }

  private createChick(x: number, index: number): Phaser.GameObjects.Sprite {
    return this.add
      .sprite(x, GROUND_Y - 14, 'chicks', 'chick-4')
      .setScale(0.11 - Math.min(index, 2) * 0.006)
      .setDepth(15)
      .setData('phase', index * 105)
      .play('chick-walk');
  }

  private createCoconutHazards(): void {
    this.coconuts = this.physics.add.group();
    const palmXs = [650, 2100, 2690, 3950];
    palmXs.forEach((x, index) => {
      this.time.addEvent({
        delay: 2500 + index * 420,
        loop: true,
        callback: () => {
          if (!this.started || this.ended || Math.abs(this.player.x - x) > 560) return;
          const alreadyFalling = this.coconuts.getChildren().some((child) => {
            const coconut = child as Phaser.Physics.Arcade.Sprite;
            return !coconut.getData('cracked') && Math.abs(coconut.x - x) < 30;
          });
          if (alreadyFalling) return;
          this.warnAndThrowCoconut(x);
        },
      });
    });
  }

  private warnAndThrowCoconut(x: number): void {
    const crown = this.palmCrowns.get(x);
    if (!crown || crown.getData('warning')) return;
    crown.setData('warning', true);
    this.tweens.add({
      targets: crown,
      angle: { from: -2.2, to: 2.2 },
      x: x + 3,
      duration: 95,
      yoyo: true,
      repeat: 2,
      ease: 'Sine.inOut',
      onComplete: () => {
        crown.setPosition(x, crown.y).setAngle(0).setData('warning', false);
        if (this.started && !this.ended && Math.abs(this.player.x - x) <= 600) {
          this.throwCoconut(x);
        }
      },
    });
  }

  private throwCoconut(x: number): void {
    const spawnX = x + Phaser.Math.Between(-42, 42);
    const throwDirection = Phaser.Math.Between(0, 1) === 0 ? -1 : 1;
    const horizontalVelocity = throwDirection * Phaser.Math.Between(190, 320);
    const verticalVelocity = Phaser.Math.Between(-760, -540);
    const coconut = this.physics.add
      .sprite(spawnX, Phaser.Math.Between(215, 245), 'objects', 'coconut-drop')
      .setScale(0.19)
      .setDepth(17)
      .setAngularVelocity(Phaser.Math.Between(-220, 220));
    const body = coconut.body as Phaser.Physics.Arcade.Body;
    body.setCircle(92, 70, 70).setGravityY(250);
    coconut.play('coconut-fall');
    this.coconuts.add(coconut);
    // Apply the impulse after group insertion so its horizontal component is never reset.
    coconut.setVelocity(horizontalVelocity, verticalVelocity);
  }

  private createRainHazards(): void {
    this.raindrops = this.physics.add.group();
    this.time.addEvent({
      delay: 2300,
      loop: true,
      callback: () => {
        if (!this.started || this.ended) return;
        const clusterScreenX = Phaser.Math.Between(170, GAME_WIDTH - 170);
        const dropCount = Phaser.Math.Between(3, 5);
        let releaseDelay = 0;
        for (let index = 0; index < dropCount; index += 1) {
          releaseDelay += index === 0 ? 0 : Phaser.Math.Between(190, 330);
          this.time.delayedCall(releaseDelay, () => {
            if (!this.started || this.ended) return;
            const x = Phaser.Math.Clamp(
              this.cameras.main.scrollX + clusterScreenX + Phaser.Math.Between(-115, 115),
              30,
              WORLD_WIDTH - 30,
            );
            const drop = this.physics.add
              .sprite(x, Phaser.Math.Between(55, 110), 'raindrops', 'rain-0')
              .setScale(0.105)
              .setDepth(18)
              .setVelocity(Phaser.Math.Between(-18, 18), Phaser.Math.Between(85, 125));
            const body = drop.body as Phaser.Physics.Arcade.Body;
            body.setSize(185, 280, true).setGravityY(12);
            drop.play('rain-fall');
            this.raindrops.add(drop);
          });
        }
      },
    });
  }

  private createGoal(): void {
    const x = WORLD_WIDTH - 155;
    this.add.rectangle(x, GROUND_Y - 75, 12, 150, 0x704021).setDepth(8);
    this.add
      .text(x + 10, GROUND_Y - 150, 'CLEAN\nKAUAʻI', {
        fontFamily: '"Baloo 2", sans-serif',
        fontSize: 24,
        fontStyle: 'bold',
        color: '#fff5c2',
        align: 'center',
        backgroundColor: '#087f69',
        padding: { x: 13, y: 8 },
        stroke: '#073e3c',
        strokeThickness: 4,
      })
      .setOrigin(0, 0.5)
      .setDepth(9);

    const zone = this.add.zone(x, GROUND_Y - 80, 125, 160);
    this.physics.add.existing(zone, true);
    this.physics.add.overlap(this.player, zone, () => this.finishGame());
  }

  private createHud(): void {
    const panel = this.add.graphics().setScrollFactor(0).setDepth(200);
    panel.fillStyle(0x063d43, 0.88).fillRoundedRect(18, 16, 360, 70, 18);
    panel.lineStyle(2, 0xffdf88, 0.55).strokeRoundedRect(18, 16, 360, 70, 18);

    this.scoreText = this.add
      .text(38, 28, 'Score  0', this.hudStyle(24))
      .setScrollFactor(0)
      .setDepth(201);
    this.litterText = this.add
      .text(38, 57, `Litter  0/${this.totalLitter}`, this.hudStyle(18))
      .setScrollFactor(0)
      .setDepth(201);
    this.livesText = this.add
      .text(251, 30, '♥ ♥ ♥', { ...this.hudStyle(25), color: '#ff776e' })
      .setScrollFactor(0)
      .setDepth(201);

    this.add
      .rectangle(735, 40, 185, 13, 0x052d33, 0.76)
      .setOrigin(0, 0.5)
      .setScrollFactor(0)
      .setDepth(200);
    this.progressBar = this.add
      .rectangle(739, 40, 1, 7, 0xffd35c)
      .setOrigin(0, 0.5)
      .setScrollFactor(0)
      .setDepth(201);
    this.add
      .text(735, 17, 'JUNGLE TRAIL', this.hudStyle(14))
      .setScrollFactor(0)
      .setDepth(201);

    this.messageText = this.add
      .text(GAME_WIDTH / 2, 106, '', {
        ...this.hudStyle(22),
        backgroundColor: 'rgba(5,45,51,0.84)',
        padding: { x: 16, y: 8 },
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(205)
      .setAlpha(0);
  }

  private hudStyle(fontSize: number): Phaser.Types.GameObjects.Text.TextStyle {
    return {
      fontFamily: '"Baloo 2", system-ui, sans-serif',
      fontSize,
      fontStyle: 'bold',
      color: '#fff8dc',
      stroke: '#063d43',
      strokeThickness: 3,
    };
  }

  private createInput(): void {
    const keyboard = this.input.keyboard!;
    this.cursors = keyboard.createCursorKeys();
    this.wasd = keyboard.addKeys({
      left: Phaser.Input.Keyboard.KeyCodes.A,
      right: Phaser.Input.Keyboard.KeyCodes.D,
      up: Phaser.Input.Keyboard.KeyCodes.W,
    }) as Record<'left' | 'right' | 'up', Phaser.Input.Keyboard.Key>;
    this.jumpKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
    this.restartKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.R);
  }

  private createStartOverlay(): void {
    const shade = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x032a31, 0.74).setOrigin(0);
    const card = this.add.graphics();
    card.fillStyle(0x073f43, 0.96).fillRoundedRect(180, 75, 600, 385, 30);
    card.lineStyle(4, 0xffd35c, 0.8).strokeRoundedRect(180, 75, 600, 385, 30);
    const title = this.add
      .text(GAME_WIDTH / 2, 117, 'GIULIA SAVES KAUAʻI', {
        fontFamily: '"Baloo 2", system-ui, sans-serif',
        fontSize: 46,
        fontStyle: 'bold',
        color: '#fff3a6',
        stroke: '#8a3a2e',
        strokeThickness: 8,
      })
      .setOrigin(0.5);
    const subtitle = this.add
      .text(
        GAME_WIDTH / 2,
        203,
        'Run through the jungle, collect litter,\nhelp the birds, catch rain, and dodge falling coconuts!',
        { ...this.hudStyle(24), align: 'center', lineSpacing: 8 },
      )
      .setOrigin(0.5);
    const controls = this.add
      .text(GAME_WIDTH / 2, 298, 'MOVE  ← →  or  A D       JUMP  ↑  W  or  SPACE', {
        ...this.hudStyle(18),
        color: '#bcebd5',
      })
      .setOrigin(0.5);
    const button = this.add
      .text(GAME_WIDTH / 2, 376, 'START ADVENTURE', {
        ...this.hudStyle(25),
        color: '#083f3c',
        backgroundColor: '#ffd35c',
        padding: { x: 28, y: 12 },
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    button.on('pointerover', () => button.setScale(1.04));
    button.on('pointerout', () => button.setScale(1));
    button.on('pointerdown', () => this.startGame());
    this.input.keyboard!.once('keydown-SPACE', () => this.startGame());
    this.input.keyboard!.once('keydown-ENTER', () => this.startGame());

    this.startOverlay = this.add
      .container(0, 0, [shade, card, title, subtitle, controls, button])
      .setScrollFactor(0)
      .setDepth(500);
  }

  private startGame(): void {
    if (this.started) return;
    this.started = true;
    this.startOverlay.destroy();
    this.showMessage('Collect the litter and protect the island!');
  }

  private handleMovement(time: number): void {
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    const left = this.cursors.left.isDown || this.wasd.left.isDown || touch.left;
    const right = this.cursors.right.isDown || this.wasd.right.isDown || touch.right;
    const grounded = body.blocked.down || body.touching.down;

    if (!grounded && this.jumpInProgress) this.wasPlayerAirborne = true;
    if (grounded && this.jumpInProgress && this.wasPlayerAirborne) {
      this.sound.play('land-sound', { volume: 0.38 });
      this.jumpInProgress = false;
      this.wasPlayerAirborne = false;
    }

    if (grounded) this.canCoyoteJumpUntil = time + 115;

    if (
      Phaser.Input.Keyboard.JustDown(this.cursors.up) ||
      Phaser.Input.Keyboard.JustDown(this.wasd.up) ||
      Phaser.Input.Keyboard.JustDown(this.jumpKey) ||
      touch.jumpPressed
    ) {
      this.jumpBufferedUntil = time + 130;
      touch.jumpPressed = false;
    }

    if (left === right) {
      this.player.setAccelerationX(0);
    } else if (left) {
      this.player.setAccelerationX(-1450).setFlipX(true);
    } else {
      this.player.setAccelerationX(1450).setFlipX(false);
    }

    if (this.jumpBufferedUntil > time && this.canCoyoteJumpUntil > time) {
      this.player.setVelocityY(-760);
      this.sound.play('jump-sound', { volume: 0.34 });
      this.jumpInProgress = true;
      this.jumpBufferedUntil = 0;
      this.canCoyoteJumpUntil = 0;
    }

    const holdingJump = this.cursors.up.isDown || this.wasd.up.isDown || this.jumpKey.isDown || touch.jump;
    if (!holdingJump && body.velocity.y < -280) this.player.setVelocityY(-280);
  }

  private updatePlayerAnimation(): void {
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    if (!body.blocked.down && !body.touching.down) {
      this.player.stop();
      this.player.setFrame(body.velocity.y < 0 ? 3 : 8);
    } else if (Math.abs(body.velocity.x) > 35) {
      this.player.play('giulia-run', true);
    } else {
      this.player.play('giulia-idle', true);
    }
  }

  private updateParallax(): void {
    const cameraX = this.cameras.main.scrollX;
    const scale = GAME_HEIGHT / 941;
    this.parallax.forEach(({ sprite, factor }) => {
      sprite.tilePositionX = (cameraX * factor) / scale;
    });
  }

  private updateBirds(): void {
    this.birds?.getChildren().forEach((child) => {
      const bird = child as Phaser.Physics.Arcade.Sprite;
      if (bird.getData('claimed')) return;
      const body = bird.body as Phaser.Physics.Arcade.Body;
      const minX = bird.getData('minX') as number;
      const maxX = bird.getData('maxX') as number;
      if (bird.x <= minX && body.velocity.x < 0) body.setVelocityX(34);
      if (bird.x >= maxX && body.velocity.x > 0) body.setVelocityX(-34);
      const direction = body.velocity.x < 0
        ? -1
        : body.velocity.x > 0
          ? 1
          : (bird.getData('direction') as number);
      bird.setData('direction', direction);
      bird.setFlipX(direction < 0);

      const inView = bird.x >= this.cameras.main.scrollX - 20
        && bird.x <= this.cameras.main.scrollX + GAME_WIDTH + 20;
      const kind = bird.getData('kind') as 'rooster' | 'hen';
      if (this.started && inView && kind === 'rooster' && !bird.getData('called')) {
        bird.setData('called', true);
        this.sound.play('rooster-call', { volume: 0.42 });
      }
      if (this.started && inView && kind === 'hen' && !bird.getData('eggLaid')) {
        bird.setData('eggLaid', true);
        this.time.delayedCall(Phaser.Math.Between(500, 900), () => this.layEgg(bird));
      }

      const chicks = (bird.getData('chicks') as Phaser.GameObjects.Sprite[] | undefined) ?? [];
      chicks.forEach((chick, index) => {
        if (!chick.active) return;
        const trailingX = bird.x - direction * (48 + index * 29);
        chick.x = Phaser.Math.Linear(chick.x, trailingX, 0.12);
        chick.y = GROUND_Y - 14 + Math.sin((this.time.now + chick.getData('phase')) / 145) * 1.5;
        chick.setFlipX(direction < 0);
      });
    });
  }

  private layEgg(hen: Phaser.Physics.Arcade.Sprite): void {
    if (!hen.active || hen.getData('claimed')) return;
    const direction = hen.getData('direction') as number;
    const body = hen.body as Phaser.Physics.Arcade.Body;
    body.setVelocityX(0);
    hen.stop().setTexture('objects', 'hen-idle');

    this.time.delayedCall(420, () => {
      if (!hen.active || hen.getData('claimed')) return;
      const egg = this.add
        .sprite(hen.x - direction * 38, GROUND_Y - 16, 'hatching-egg', 'egg-0')
        .setScale(0.12)
        .setDepth(14)
        .setFlipX(direction < 0)
        .play('egg-hatch');
      const eggs = (hen.getData('eggs') as Phaser.GameObjects.Sprite[]) ?? [];
      eggs.push(egg);
      hen.setData('eggs', eggs);
      egg.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => this.hatchEgg(hen, egg));

      body.setVelocityX(direction * 34);
      hen.play('hen-walk');
    });
  }

  private hatchEgg(hen: Phaser.Physics.Arcade.Sprite, egg: Phaser.GameObjects.Sprite): void {
    if (!egg.active) return;
    const eggs = ((hen.getData('eggs') as Phaser.GameObjects.Sprite[] | undefined) ?? [])
      .filter((candidate) => candidate !== egg);
    hen.setData('eggs', eggs);
    if (!hen.active || hen.getData('claimed')) {
      egg.destroy();
      return;
    }

    const chicks = (hen.getData('chicks') as Phaser.GameObjects.Sprite[] | undefined) ?? [];
    const chick = this.createChick(egg.x, chicks.length);
    chick.setFlipX((hen.getData('direction') as number) < 0);
    chicks.push(chick);
    hen.setData('chicks', chicks);
    egg.destroy();
    this.sparkle(chick.x, chick.y - 8);
  }

  private updateChickAmbience(): void {
    if (!this.chickAmbience) return;
    const left = this.cameras.main.scrollX - 35;
    const right = this.cameras.main.scrollX + GAME_WIDTH + 35;
    const visibleFamily = this.birds?.getChildren().some((child) => {
      const bird = child as Phaser.Physics.Arcade.Sprite;
      if (!bird.active || bird.getData('claimed')) return false;
      const chicks = (bird.getData('chicks') as Phaser.GameObjects.Sprite[] | undefined) ?? [];
      return chicks.some((chick) => chick.active && chick.x >= left && chick.x <= right);
    });
    const shouldPlay = this.started && !this.ended && Boolean(visibleFamily);
    if (shouldPlay && !this.chickAmbience.isPlaying) this.chickAmbience.play();
    if (!shouldPlay && this.chickAmbience.isPlaying) this.chickAmbience.stop();
  }

  private updateCoconuts(): void {
    this.coconuts?.getChildren().forEach((child) => {
      const coconut = child as Phaser.Physics.Arcade.Sprite;
      if (!coconut.active || coconut.getData('cracked')) return;
      const overGround = SOLID_SEGMENTS.some(([start, end]) => coconut.x >= start && coconut.x <= end);
      if ((!overGround && coconut.y >= GROUND_Y) || coconut.y > GAME_HEIGHT + 90) coconut.destroy();
    });
  }

  private updateRaindrops(): void {
    this.raindrops?.getChildren().forEach((child) => {
      const drop = child as Phaser.Physics.Arcade.Sprite;
      if (!drop.active || drop.getData('splashing')) return;
      const overGround = SOLID_SEGMENTS.some(([start, end]) => drop.x >= start && drop.x <= end);
      if ((!overGround && drop.y >= GROUND_Y) || drop.y > GAME_HEIGHT + 90) drop.destroy();
    });
  }

  private updateProgress(): void {
    if (!this.player || !this.progressBar) return;
    const progress = Phaser.Math.Clamp(this.player.x / WORLD_WIDTH, 0, 1);
    this.progressBar.width = 177 * progress;
  }

  private updateCheckpoints(): void {
    const checkpoint = this.player.x >= 3344 ? 2 : this.player.x >= 1672 ? 1 : 0;
    if (checkpoint <= this.lastCheckpoint) return;
    this.lastCheckpoint = checkpoint;
    this.respawnX = checkpoint === 1 ? 1760 : 3435;
    this.showMessage(`Checkpoint ${checkpoint + 1} reached!`);
  }

  private collectLitter(
    playerObject: ArcadeCollisionObject,
    itemObject: ArcadeCollisionObject,
  ): void {
    const player = playerObject as Phaser.Physics.Arcade.Sprite;
    const item = itemObject as Phaser.Physics.Arcade.Sprite;
    if (!item.active) return;
    if (item.getData('platformPickup')) {
      const playerBody = player.body as Phaser.Physics.Arcade.Body;
      // Passing upward through a one-way platform must not collect the item.
      // Giulia must be above it and descending (or already standing there).
      if (playerBody.velocity.y < 0 || player.y >= item.y) return;
    }
    const x = item.x;
    const y = item.y;
    item.disableBody(true, true);
    this.sound.play('litter-collect', { volume: 0.48 });
    this.score += 100;
    this.litterCollected += 1;
    this.updateHud();
    this.sparkle(x, y);
    this.popScore(x, y, '+100');
    if (this.litterCollected === this.totalLitter) this.showMessage('Amazing! You found every piece of litter!');
  }

  private touchBird(
    _playerObject: ArcadeCollisionObject,
    birdObject: ArcadeCollisionObject,
  ): void {
    const bird = birdObject as Phaser.Physics.Arcade.Sprite;
    if (bird.getData('claimed') as boolean) return;
    bird.setData('claimed', true);
    this.sound.play('bird-collect', { volume: 0.42 });
    this.score += 50;
    this.updateHud();
    const chicks = (bird.getData('chicks') as Phaser.GameObjects.Sprite[] | undefined) ?? [];
    const eggs = (bird.getData('eggs') as Phaser.GameObjects.Sprite[] | undefined) ?? [];
    this.popScore(bird.x, bird.y - 45, chicks.length > 0 ? '+50 bird family!' : '+50 bird friend!');
    this.sparkle(bird.x, bird.y - 15);
    bird.stop().setVelocity(0, 0).disableBody(false, false);
    eggs.forEach((egg) => {
      if (egg.active) egg.destroy();
    });
    chicks.forEach((chick, index) => {
      chick.stop();
      this.tweens.add({
        targets: chick,
        y: chick.y - 24 - index * 4,
        alpha: 0,
        duration: 300 + index * 45,
        ease: 'Cubic.out',
        onComplete: () => chick.destroy(),
      });
    });
    this.tweens.add({
      targets: bird,
      y: bird.y - 34,
      alpha: 0,
      scaleX: bird.scaleX * 1.12,
      scaleY: bird.scaleY * 1.12,
      duration: 360,
      ease: 'Cubic.out',
      onComplete: () => bird.destroy(),
    });
  }

  private touchFlyingBird(
    _playerObject: ArcadeCollisionObject,
    birdObject: ArcadeCollisionObject,
  ): void {
    const bird = birdObject as Phaser.Physics.Arcade.Sprite;
    if (!bird.active || bird.getData('claimed')) return;
    bird.setData('claimed', true);
    (bird.getData('flightTween') as Phaser.Tweens.Tween | undefined)?.stop();
    bird.stop().disableBody(false, false);
    this.sound.play('bird-collect', { volume: 0.42 });
    this.score += 75;
    this.updateHud();
    this.popScore(bird.x, bird.y - 30, '+75 ʻiʻiwi!');
    this.sparkle(bird.x, bird.y);
    this.tweens.add({
      targets: bird,
      y: bird.y - 35,
      alpha: 0,
      scaleX: bird.scaleX * 1.12,
      scaleY: bird.scaleY * 1.12,
      duration: 320,
      ease: 'Cubic.out',
      onComplete: () => bird.destroy(),
    });
  }

  private hitByCoconut(
    _playerObject: ArcadeCollisionObject,
    coconutObject: ArcadeCollisionObject,
  ): void {
    const coconut = coconutObject as Phaser.Physics.Arcade.Sprite;
    if (!coconut.active) return;
    if (coconut.getData('cracked')) {
      this.collectCoconutBonus(coconut);
      return;
    }
    if (this.invulnerable) return;
    coconut.destroy();
    this.loseLife('Ouch! Dodge the coconuts!');
  }

  private hitByRaindrop(
    _playerObject: ArcadeCollisionObject,
    dropObject: ArcadeCollisionObject,
  ): void {
    const drop = dropObject as Phaser.Physics.Arcade.Sprite;
    if (!drop.active || drop.getData('splashing')) return;
    const { x, y } = drop;
    drop.destroy();
    this.score += 25;
    this.updateHud();
    this.sparkle(x, y);
    this.popScore(x, y - 30, '+25 drink!');
  }

  private hitWater(): void {
    this.loseLife('Splash! Avoid the deep water!');
  }

  private splashRaindrop(
    firstObject: ArcadeCollisionObject,
    secondObject: ArcadeCollisionObject,
  ): void {
    const drop = [firstObject, secondObject]
      .map((object) => this.spriteFromCollision(object))
      .find((sprite) => sprite && this.raindrops.contains(sprite));
    if (!drop || !drop.active || drop.getData('splashing')) return;
    drop.setData('splashing', true);
    drop.setVelocity(0, 0).setAcceleration(0, 0).setAngularVelocity(0);
    (drop.body as Phaser.Physics.Arcade.Body).enable = false;
    drop.play('rain-splash');
    this.time.delayedCall(300, () => {
      if (drop.active) drop.destroy();
    });
  }

  private collectCoconutBonus(coconut: Phaser.Physics.Arcade.Sprite): void {
    if (coconut.getData('claimed')) return;
    coconut.setData('claimed', true);
    const { x, y } = coconut;
    coconut.destroy();
    this.score += 250;
    this.updateHud();
    this.sparkle(x, y - 10);
    this.popScore(x, y - 35, '+250 coconut bonus!');
  }

  private crackCoconut(
    firstObject: ArcadeCollisionObject,
    secondObject: ArcadeCollisionObject,
  ): void {
    const coconut = [firstObject, secondObject]
      .map((object) => this.spriteFromCollision(object))
      .find((sprite) => sprite && this.coconuts.contains(sprite));
    if (!coconut) return;
    if (!coconut.active || coconut.getData('cracked')) return;
    coconut.setData('cracked', true);
    coconut.stop().setTexture('objects', 'coconut-cracked').setVelocity(0, 0).setAngularVelocity(0).setAngle(0);
    const body = coconut.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false).setImmovable(true).setSize(220, 125, true);
    this.time.delayedCall(5000, () => {
      if (coconut.active) coconut.destroy();
    });
  }

  private spriteFromCollision(object: ArcadeCollisionObject): Phaser.Physics.Arcade.Sprite | undefined {
    const wrapped = object as unknown as { gameObject?: unknown };
    const candidate = wrapped.gameObject ?? object;
    return candidate instanceof Phaser.Physics.Arcade.Sprite ? candidate : undefined;
  }

  private loseLife(message: string): void {
    if (this.invulnerable || this.ended) return;
    this.jumpInProgress = false;
    this.wasPlayerAirborne = false;
    this.lives -= 1;
    this.updateHud();
    if (this.lives <= 0) {
      this.endGame(false);
      return;
    }

    this.invulnerable = true;
    this.showMessage(message);
    this.player.setPosition(this.respawnX, GROUND_Y - 110).setVelocity(0, 0);
    this.tweens.add({
      targets: this.player,
      alpha: 0.2,
      duration: 90,
      yoyo: true,
      repeat: 7,
      onComplete: () => {
        this.player.setAlpha(1);
        this.invulnerable = false;
      },
    });
  }

  private finishGame(): void {
    if (this.ended || !this.started) return;
    const cleanEnough = this.litterCollected >= Math.ceil(this.totalLitter * 0.7);
    if (!cleanEnough) {
      this.showMessage(`Find ${Math.ceil(this.totalLitter * 0.7) - this.litterCollected} more pieces of litter first!`);
      this.player.setVelocityX(-260);
      return;
    }
    this.score += this.litterCollected === this.totalLitter ? 500 : 250;
    this.updateHud();
    this.endGame(true);
  }

  private endGame(won: boolean): void {
    this.ended = true;
    this.player.setVelocity(0, 0);
    this.physics.pause();

    const shade = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x032a31, 0.76).setOrigin(0);
    const card = this.add.graphics();
    card.fillStyle(0x073f43, 0.97).fillRoundedRect(210, 105, 540, 325, 28);
    card.lineStyle(4, won ? 0xffd35c : 0xff776e, 0.85).strokeRoundedRect(210, 105, 540, 325, 28);
    const heading = this.add
      .text(GAME_WIDTH / 2, 158, won ? 'KAUAʻI IS SHINING!' : 'TRY AGAIN, GIULIA!', {
        ...this.hudStyle(38),
        color: won ? '#fff3a6' : '#ffaaa3',
      })
      .setOrigin(0.5);
    const summary = this.add
      .text(
        GAME_WIDTH / 2,
        245,
        won
          ? `You collected ${this.litterCollected}/${this.totalLitter} pieces of litter.\nFinal score: ${this.score}`
          : `You collected ${this.litterCollected}/${this.totalLitter} pieces.\nThe jungle is ready for another run!`,
        { ...this.hudStyle(23), align: 'center', lineSpacing: 8 },
      )
      .setOrigin(0.5);
    const restart = this.add
      .text(GAME_WIDTH / 2, 355, 'PLAY AGAIN', {
        ...this.hudStyle(24),
        color: '#083f3c',
        backgroundColor: '#ffd35c',
        padding: { x: 30, y: 11 },
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    // A fixed child inside a Container can retain a world-offset hit area after a long camera scroll.
    // Listening on the Scene input makes the visible Play Again prompt reliable at every camera x.
    this.input.once('pointerup', () => this.restartGame());
    this.restartKey.once('down', () => this.restartGame());
    this.add
      .container(0, 0, [shade, card, heading, summary, restart])
      .setScrollFactor(0)
      .setDepth(600);
  }

  private restartGame(): void {
    this.physics.resume();
    this.scene.restart();
  }

  private sparkle(x: number, y: number): void {
    const sparkle = this.add.image(x, y, 'objects', 'sparkle').setScale(0.16).setDepth(30);
    this.tweens.add({
      targets: sparkle,
      alpha: 0,
      scale: 0.34,
      angle: 90,
      duration: 420,
      onComplete: () => sparkle.destroy(),
    });
  }

  private popScore(x: number, y: number, label: string): void {
    const text = this.add.text(x, y, label, { ...this.hudStyle(18), color: '#fff3a6' }).setOrigin(0.5).setDepth(40);
    this.tweens.add({
      targets: text,
      y: y - 55,
      alpha: 0,
      duration: 850,
      ease: 'Cubic.out',
      onComplete: () => text.destroy(),
    });
  }

  private showMessage(message: string): void {
    this.messageText.setText(message).setAlpha(1);
    this.tweens.killTweensOf(this.messageText);
    this.tweens.add({
      targets: this.messageText,
      alpha: 0,
      delay: 1700,
      duration: 500,
    });
  }

  private updateHud(): void {
    this.scoreText.setText(`Score  ${this.score}`);
    this.litterText.setText(`Litter  ${this.litterCollected}/${this.totalLitter}`);
    this.livesText.setText(Array.from({ length: this.lives }, () => '♥').join(' '));
  }
}

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  backgroundColor: '#31aee8',
  pixelArt: true,
  roundPixels: true,
  physics: {
    default: 'arcade',
    arcade: {
      gravity: { x: 0, y: 1850 },
      debug: false,
    },
  },
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  scene: [GameScene],
});
