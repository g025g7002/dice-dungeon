(function () {
  'use strict';

  const GRID_SIZE = 9;
  const START_POS = { r: 0, c: 0 };
  const BOSS_POS = { r: 8, c: 8 };
  const DICE_PER_STAGE = 4;
  const MAX_CONTENT_PER_DIE = 3;
  const MIN_TOTAL_COMBAT_FACES = 10; // 4骰24面，战斗面>=10 => 非战斗面<=14 < 最短路径15格

  const DIRS = {
    north: { dr: -1, dc: 0, opposite: 'south' },
    east:  { dr: 0,  dc: 1, opposite: 'west'  },
    south: { dr: 1,  dc: 0, opposite: 'north' },
    west:  { dr: 0,  dc: -1, opposite: 'east' },
  };
  const DIR_ORDER = ['north', 'east', 'south', 'west'];

  // 每颗骰子展开道路的专属描边颜色（避开格子类型用色，保证暗底可辨识）
  const DIE_FRAME_COLORS = ['#ffd166', '#5ce0b8', '#ff7ad9', '#7aa5ff'];

  // 标准骰子标号：idx 0..5 => 1..6 号面，严格 1对6、2对5、3对4
  const CUBE_SLOT_META = [
    { id: 0, num: 1, oppId: 5, oppNum: 6, pairText: '1对6' },
    { id: 1, num: 2, oppId: 4, oppNum: 5, pairText: '2对5' },
    { id: 2, num: 3, oppId: 3, oppNum: 4, pairText: '3对4' },
    { id: 3, num: 4, oppId: 2, oppNum: 3, pairText: '4对3' },
    { id: 4, num: 5, oppId: 1, oppNum: 2, pairText: '5对2' },
    { id: 5, num: 6, oppId: 0, oppNum: 1, pairText: '6对1' },
  ];

  const STAGES = [
    {
      index: 0,
      name: '外围扇区',
      nameJa: '外縁セクタ',
      enemyScale: 1.0,
      rewardScale: 1.0,
      clearGold: 35,
      entryHeal: 0,
      boss: {
        name: '扇区防卫核',
        nameJa: 'セクタ防衛核',
        hp: 140,
        atk: 22,
        def: 9,
        desc: '镇守扇区边缘的防卫核心。若逃避过多战斗导致攻防不足，将无法击穿其装甲。',
        descJa: 'セクタの奥に座す防衛コア。戦闘を避けすぎて攻防が足りないと、その装甲を貫けない。',
      },
    },
    {
      index: 1,
      name: '过热扇区',
      nameJa: '過熱セクタ',
      enemyScale: 1.55,
      rewardScale: 1.35,
      clearGold: 50,
      entryHeal: 35,
      boss: {
        name: '净化执行体',
        nameJa: 'パージ実行体',
        hp: 235,
        atk: 36,
        def: 18,
        desc: '掌管过热清除程序的监察执行体，善用改造后的骰子规划路线方能取胜。',
        descJa: '過熱パージプログラムを束ねる監察実行体。改造したダイスで賢く道を敷く者だけが勝てる。',
      },
    },
    {
      index: 2,
      name: '核心领域',
      nameJa: '中枢領域',
      enemyScale: 2.2,
      rewardScale: 1.7,
      clearGold: 80,
      entryHeal: 45,
      boss: {
        name: '暴走中枢AI',
        nameJa: '暴走中枢AI',
        hp: 340,
        atk: 52,
        def: 28,
        desc: '暴走的中枢 AI 本体。合理利用分岔规避与攻防成长，完成核心重启的最后一战。',
        descJa: '暴走した中枢 AI 本体。分岐回避と攻防の成長を使いこなし、コア再起動の最後の戦いへ。',
      },
    },
  ];

  const FACE_TEMPLATES = {
    empty_road: {
      key: 'empty_road',
      category: 'empty_road',
      name: '空地道路',
      nameJa: '空地通路',
      shortName: '空地',
      shortNameJa: '空地',
      icon: 'road_dot',
      desc: '干净安全的石板空地，无任何事件，可用于快速铺路与制造分岔。',
      descJa: '何も起きない安全な石畳。素早く道を敷いたり分岐を作ったりできます。',
    },
    combat_skirmisher: {
      key: 'combat_skirmisher',
      category: 'combat',
      name: '巡逻ICE',
      nameJa: '哨戒ICE',
      shortName: '哨戒战',
      shortNameJa: '哨戒戦',
      icon: 'sword',
      baseEnemy: { hp: 24, atk: 10, def: 2 },
      reward: { atk: 2, def: 1, gold: 13, hp: 0 },
      desc: '基础低损战斗。击败稳定获得 +2 ATK / +1 DEF 与MEM。',
      descJa: '基本の低損戦闘。撃破で安定して +2 ATK / +1 DEF とMEMを獲得。',
    },
    combat_armored: {
      key: 'combat_armored',
      category: 'combat',
      name: '重装ICE',
      nameJa: '重装ICE',
      shortName: '重装战',
      shortNameJa: '重装戦',
      icon: 'shield_sword',
      baseEnemy: { hp: 26, atk: 13, def: 5 },
      reward: { atk: 1, def: 3, gold: 16, hp: 0 },
      desc: '高防怪物。提升攻击后再迎战战损更低；击败大幅提升防御。',
      descJa: '高防御の敵。先に攻撃を上げると損耗を抑えやすい。撃破で大幅に防御強化。',
    },
    combat_berserk: {
      key: 'combat_berserk',
      category: 'combat',
      name: '暴走ICE',
      nameJa: '暴走ICE',
      shortName: '暴走战',
      shortNameJa: '暴走戦',
      icon: 'skull_blade',
      baseEnemy: { hp: 34, atk: 19, def: 3 },
      reward: { atk: 4, def: 2, gold: 25, hp: 0 },
      desc: '高危强敌！前期直面会大失血，推荐用十字/T形展开将其甩到不走的岔路上规避！',
      descJa: '高リスクの強敵！序盤の正面突破は大失血。十字/T字分岐で行かない側へ捨てる回避が推奨！',
    },
    combat_shrine_guard: {
      key: 'combat_shrine_guard',
      category: 'combat',
      name: '哨卫程序',
      nameJa: '哨衛プログラム',
      shortName: '哨卫战',
      shortNameJa: '哨衛戦',
      icon: 'star',
      triggersEvent: true,
      baseEnemy: { hp: 22, atk: 11, def: 2 },
      reward: { atk: 1, def: 0, gold: 10, hp: 0 },
      desc: '看守古老遗迹的轻装守卫。击败后除战利品外，立即触发一次【随机异象】抉择！',
      descJa: '古い遺跡を守る軽装の衛兵。撃破で戦利品に加えて【随机异象】が即発生！',
    },
    treasure_basic: {
      key: 'treasure_basic',
      category: 'treasure',
      name: '数据缓存匣',
      nameJa: 'データキャッシュ',
      shortName: '缓存匣',
      shortNameJa: 'キャッシュ',
      icon: 'chest',
      tier: 1,
      desc: '开启后从三件秘宝中任选其一（+攻击 / +防御 / +生命上限与回复）。',
      descJa: '秘宝3つから1つ選択（+攻撃 / +防御 / +HP上限＆回復）。',
    },
    heal_basic: {
      key: 'heal_basic',
      category: 'heal',
      name: '修复节点',
      nameJa: 'リペアノード',
      shortName: '修复',
      shortNameJa: 'リペア',
      icon: 'chalice',
      healAmount: 38,
      bonusMaxHp: 6,
      desc: '恢复 38 点生命值；若生命回满，额外提升 6 点生命上限。',
      descJa: 'HPを38回復。全快すれば上限がさらに+6。',
    },
    event_basic: {
      key: 'event_basic',
      category: 'event',
      name: '随机异象',
      nameJa: 'アノマリ',
      shortName: '异象',
      shortNameJa: '异象',
      icon: 'star',
      tier: 1,
      shopCost: 22,
      desc: '触发网格随机异象（游走补丁程序或过载祭坛），用 MEM 或耐久换取高额强化。',
      descJa: 'ランダムな异象（流浪の鍛冶屋か古の祭壇）。MEMや体力を対価に高い強化を。',
    },

    combat_bounty: {
      key: 'combat_bounty',
      category: 'combat',
      name: '通缉木马',
      nameJa: '手配トロイ',
      shortName: '通缉战',
      shortNameJa: '手配戦',
      icon: 'bounty',
      shopCost: 26,
      baseEnemy: { hp: 28, atk: 12, def: 3 },
      reward: { atk: 2, def: 2, gold: 30, hp: 0 },
      desc: '【进阶战斗】攻守适中的通缉目标，击败同时 +2 ATK / +2 DEF 并获大量MEM。',
      descJa: '【上位戦闘】攻守バランスの良い賞金首。撃破で +2 ATK / +2 DEF と大量MEM。',
    },
    combat_duelist: {
      key: 'combat_duelist',
      category: 'combat',
      name: '对战模拟体',
      nameJa: '戦闘シミュラント',
      shortName: '模拟战',
      shortNameJa: '模擬戦',
      icon: 'sword',
      shopCost: 24,
      baseEnemy: { hp: 30, atk: 11, def: 1 },
      reward: { atk: 4, def: 0, gold: 15, hp: 0 },
      desc: '【进阶战斗】低护甲试炼机关，击败直接提升 4 点基础攻击力。',
      descJa: '【上位戦闘】低装甲の試練シミュラント。撃破で基礎攻撃力が一気に+4。',
    },
    combat_paladin: {
      key: 'combat_paladin',
      category: 'combat',
      name: '守护进程',
      nameJa: 'ガーディアン',
      shortName: '守护战',
      shortNameJa: '守護戦',
      icon: 'shield_sword',
      shopCost: 26,
      baseEnemy: { hp: 26, atk: 12, def: 4 },
      reward: { atk: 1, def: 3, gold: 14, hp: 14 },
      desc: '【进阶战斗】击败获得 +1 ATK / +3 DEF，并恢复 14 点生命值。',
      descJa: '【上位戦闘】撃破で +1 ATK / +3 DEF、さらに HP を14回復。',
    },
    treasure_royal: {
      key: 'treasure_royal',
      category: 'treasure',
      name: '深层数据库',
      nameJa: '深層データキャッシュ',
      shortName: '深层库',
      shortNameJa: '深層庫',
      icon: 'chest_crown',
      tier: 2,
      shopCost: 32,
      desc: '【进阶宝物】高阶遗物三选一（+6 ATK / +6 DEF / +40 生命与上限）。',
      descJa: '【上位宝物】高位の遺物3択（+6 ATK / +6 DEF / +40 HP＆上限）。',
    },
    heal_sacred: {
      key: 'heal_sacred',
      category: 'heal',
      name: '系统还原点',
      nameJa: 'リストアポイント',
      shortName: '还原点',
      shortNameJa: 'リストア',
      icon: 'chalice',
      healAmount: 55,
      bonusMaxHp: 12,
      shopCost: 28,
      desc: '【进阶回复】恢复 55 点生命值，并直接提升 12 点生命上限。',
      descJa: '【上位回復】HPを55回復し、上限を直接+12。',
    },
  };

  const WORKSHOP_RUNE_KEYS = [
    'empty_road',
    'combat_bounty',
    'combat_duelist',
    'combat_paladin',
    'treasure_royal',
    'heal_sacred',
    'event_basic',
  ];

  // =========================================================================
  // 回合制骰子战斗系统数据（依据企画書：共通ダイス × 敵インテントダイス）
  // =========================================================================
  // 各骰面的战斗效果：
  //   attack  = 对敌造成伤害（基础值 + 勇者ATK加成）
  //   defend  = 获得本回合护盾
  //   heal    = 回复生命
  //   reroll  = 战术重掷：重掷一颗未使用的己方骰或敌方意图骰
  //   flip    = 对面反转(1↔6)：翻转一颗未使用的己方骰或敌方意图骰到对立面
  //   hybrid  = 攻击 + 同时获得护盾
  const FACE_BATTLE_EFFECTS = {
    empty_road:          { type: 'attack', dmg: 4 },
    combat_skirmisher:   { type: 'attack', dmg: 8 },
    combat_armored:      { type: 'defend', shield: 6 },
    combat_berserk:      { type: 'attack', dmg: 13 },
    combat_shrine_guard: { type: 'reroll' },
    treasure_basic:      { type: 'defend', shield: 4 },
    treasure_royal:      { type: 'defend', shield: 9 },
    heal_basic:          { type: 'heal', heal: 5 },
    heal_sacred:         { type: 'heal', heal: 9 },
    event_basic:         { type: 'flip' },
    combat_bounty:       { type: 'attack', dmg: 10 },
    combat_duelist:      { type: 'attack', dmg: 12 },
    combat_paladin: { type: 'hybrid', dmg: 5, shield: 4 },
  };

  // 敌人意图骰配置（6面，无空过面；大招置于6番[idx5]、弱攻击置于1番[idx0]，翻转反制才有意义）
  // kind: atk=直接伤害 / def=敌方获得护盾 / buff=本场战斗敌方攻击永久+N
  const ENEMY_BATTLE_PROFILES = {
    combat_skirmisher: {
      baseHp: 34,
      dieFaces: [
        { kind: 'atk', v: 5 }, { kind: 'atk', v: 6 }, { kind: 'atk', v: 7 },
        { kind: 'def', v: 4 }, { kind: 'atk', v: 6 }, { kind: 'atk', v: 9 },
      ],
    },
        combat_armored: {
      baseHp: 44,
      dieFaces: [
        { kind: 'atk', v: 6 }, { kind: 'def', v: 6 }, { kind: 'atk', v: 9 },
        { kind: 'def', v: 5 }, { kind: 'atk', v: 8 }, { kind: 'atk', v: 11 },
      ],
    },
        combat_berserk: {
      baseHp: 56,
      dieFaces: [
        { kind: 'atk', v: 7 }, { kind: 'atk', v: 10 }, { kind: 'atk', v: 9 },
        { kind: 'atk', v: 12 }, { kind: 'atk', v: 7 }, { kind: 'atk', v: 18 },
      ],
    },
        combat_shrine_guard: {
      baseHp: 32,
      dieFaces: [
        { kind: 'atk', v: 5 }, { kind: 'atk', v: 7 }, { kind: 'atk', v: 9 },
        { kind: 'buff', v: 3 }, { kind: 'atk', v: 7 }, { kind: 'atk', v: 11 },
      ],
    },
        combat_bounty: {
      baseHp: 46,
      dieFaces: [
        { kind: 'atk', v: 8 }, { kind: 'atk', v: 10 }, { kind: 'atk', v: 9 },
        { kind: 'atk', v: 13 }, { kind: 'def', v: 6 }, { kind: 'atk', v: 13 },
      ],
    },
        combat_duelist: {
      baseHp: 42,
      dieFaces: [
        { kind: 'atk', v: 7 }, { kind: 'atk', v: 9 }, { kind: 'atk', v: 12 },
        { kind: 'atk', v: 10 }, { kind: 'atk', v: 8 }, { kind: 'atk', v: 15 },
      ],
    },
        combat_paladin: {
      baseHp: 48,
      dieFaces: [
        { kind: 'atk', v: 6 }, { kind: 'def', v: 7 }, { kind: 'atk', v: 10 },
        { kind: 'atk', v: 9 }, { kind: 'def', v: 6 }, { kind: 'atk', v: 12 },
      ],
    },
  };

  const BOSS_BATTLE_PROFILES = [
    {
      dieFaces: [
        { kind: 'atk', v: 10 }, { kind: 'atk', v: 13 }, { kind: 'atk', v: 15 },
        { kind: 'buff', v: 4 }, { kind: 'atk', v: 12 }, { kind: 'atk', v: 22 },
      ],
    },
    {
      dieFaces: [
        { kind: 'atk', v: 14 }, { kind: 'atk', v: 17 }, { kind: 'atk', v: 20 },
        { kind: 'def', v: 8 }, { kind: 'buff', v: 5 }, { kind: 'atk', v: 28 },
      ],
    },
    {
      dieFaces: [
        { kind: 'atk', v: 17 }, { kind: 'atk', v: 20 }, { kind: 'atk', v: 24 },
        { kind: 'buff', v: 5 }, { kind: 'atk', v: 19 }, { kind: 'atk', v: 34 },
      ],
    },
  ];

  function createInitialDiceBag() {
    return [
      {
        id: 0,
        title: '1号缓存骰',
        titleJa: '①キャッシュダイス',
        shortTitle: '①缓存',
        shortTitleJa: '①キャッシュ',
        faces: ['empty_road', 'combat_skirmisher', 'treasure_basic', 'event_basic', 'combat_armored', 'empty_road'],
      },
      {
        id: 1,
        title: '2号修复骰',
        titleJa: '②リペアダイス',
        shortTitle: '②修复',
        shortTitleJa: '②リペア',
        faces: ['heal_basic', 'empty_road', 'combat_skirmisher', 'combat_berserk', 'combat_shrine_guard', 'empty_road'],
      },
      {
        id: 2,
        title: '3号异象骰',
        titleJa: '③异象ダイス',
        shortTitle: '③异象',
        shortTitleJa: '③异象',
        faces: ['empty_road', 'combat_skirmisher', 'event_basic', 'empty_road', 'combat_berserk', 'combat_shrine_guard'],
      },
      {
        id: 3,
        title: '4号战斗骰',
        titleJa: '④戦闘ダイス',
        shortTitle: '④战斗',
        shortTitleJa: '④戦闘',
        faces: ['combat_skirmisher', 'empty_road', 'combat_armored', 'event_basic', 'empty_road', 'combat_berserk'],
      },
    ];
  }

  // =========================================================================
  // i18n 辅助
  // =========================================================================
  const isJa = () => window.I18N.lang === 'ja';
  function tplName(tpl) { return isJa() && tpl.nameJa ? tpl.nameJa : tpl.name; }
  function tplShort(tpl) { return isJa() && tpl.shortNameJa ? tpl.shortNameJa : tpl.shortName; }
  function tplDesc(tpl) { return isJa() && tpl.descJa ? tpl.descJa : tpl.desc; }
  function objName(o) { return isJa() && o.nameJa ? o.nameJa : o.name; }
  function objShort(o) { return isJa() && o.shortTitleJa ? o.shortTitleJa : (o.shortTitle || o.name); }
  function dieTitle(d) { return isJa() && d.titleJa ? d.titleJa : d.title; }
  function dieShort(d) { return isJa() && d.shortTitleJa ? d.shortTitleJa : d.shortTitle; }

  // =========================================================================
  // WebAudio 轻量合成音效
  // =========================================================================
  let audioCtx = null;
  function playTone(freq, duration, type = 'sine', gainVal = 0.055, slideTo = null) {
    try {
      if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        audioCtx = new AC();
      }
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(slideTo, audioCtx.currentTime + duration);
      }
      gain.gain.setValueAtTime(gainVal, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + duration);
    } catch (_) {}
  }

  function sfxRoll() {
    playTone(250, 0.08, 'triangle', 0.07, 470);
    setTimeout(() => playTone(390, 0.1, 'triangle', 0.06, 560), 70);
  }
  function sfxFold() { playTone(520, 0.065, 'sine', 0.05, 670); }
  function sfxRotate() { playTone(350, 0.055, 'triangle', 0.045, 420); }
  function sfxCombat() {
    playTone(170, 0.11, 'sawtooth', 0.06, 95);
    setTimeout(() => playTone(260, 0.09, 'triangle', 0.06, 180), 75);
  }
  function sfxGood() {
    playTone(440, 0.09, 'sine', 0.06, 660);
    setTimeout(() => playTone(660, 0.14, 'sine', 0.06, 880), 80);
  }

  // =========================================================================
  // 纯几何 SVG 图标库
  // =========================================================================
  // 真实骰子的点数排列面（1~6 标准 pip 布局，3×3 网格）
  function pipHTML(num, extraClass = '') {
    const layouts = {
      1: [4],
      2: [0, 8],
      3: [0, 4, 8],
      4: [0, 2, 6, 8],
      5: [0, 2, 4, 6, 8],
      6: [0, 2, 3, 5, 6, 8],
    };
    const filled = new Set(layouts[num] || []);
    let cells = '';
    for (let i = 0; i < 9; i++) {
      cells += filled.has(i) ? '<span class="pip"></span>' : '<span class="pip-hole"></span>';
    }
    return `<span class="pipface ${extraClass}" aria-label="${num}">${cells}</span>`;
  }

  function getSvgIcon(icon, size = 20) {
    const common = `width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"`;
    switch (icon) {
      case 'road_dot':
        return `<svg ${common}><rect x="8" y="8" width="8" height="8" rx="2" stroke-opacity="0.45"/></svg>`;
      case 'start':
        return `<svg ${common}><circle cx="12" cy="12" r="8"/><polygon points="12 7 15 12 12 17 9 12" fill="currentColor"/></svg>`;
      case 'boss':
        return `<svg ${common}><path d="M4 18L6 8l6 4 6-4 2 10H4z"/><line x1="4" y1="21" x2="20" y2="21"/><circle cx="12" cy="6" r="1.5" fill="currentColor"/></svg>`;
      case 'sword':
        return `<svg ${common}><polyline points="14.5 17.5 3 6 3 3 6 3 17.5 14.5"/><line x1="13" y1="19" x2="19" y2="13"/><line x1="16" y1="16" x2="20" y2="20"/><line x1="19" y1="21" x2="21" y2="19"/></svg>`;
      case 'shield_sword':
        return `<svg ${common}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="9" y1="11" x2="15" y2="11"/></svg>`;
      case 'skull_blade':
        return `<svg ${common}><path d="M6 4l12 12"/><path d="M18 4L6 16"/><circle cx="12" cy="12" r="4" fill="#2a1621"/><line x1="4" y1="18" x2="8" y2="14"/><line x1="20" y1="18" x2="16" y2="14"/></svg>`;
      case 'bounty':
        return `<svg ${common}><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><line x1="12" y1="2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22"/><line x1="2" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="22" y2="12"/></svg>`;
      case 'chest':
        return `<svg ${common}><rect x="3" y="8" width="18" height="12" rx="2"/><path d="M3 12h18"/><path d="M7 8V6a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v2"/><rect x="10.5" y="10.5" width="3" height="4" rx="0.5"/></svg>`;
      case 'chest_crown':
        return `<svg ${common}><rect x="3" y="9" width="18" height="11" rx="2"/><path d="M3 13h18"/><path d="M7 6l2.5 2L12 5l2.5 3L17 6"/></svg>`;
      case 'chalice':
        return `<svg ${common}><path d="M12 3c-4 4.5-6 7.5-6 10.5a6 6 0 0 0 12 0C18 10.5 16 7.5 12 3z"/><line x1="12" y1="11" x2="12" y2="16"/><line x1="9.5" y1="13.5" x2="14.5" y2="13.5"/></svg>`;
      case 'star':
        return `<svg ${common}><polygon points="12 2 14.8 8.8 22 9.5 16.5 14.2 18.2 21.3 12 17.5 5.8 21.3 7.5 14.2 2 9.5 9.2 8.8 12 2"/></svg>`;
      default:
        return `<svg ${common}><rect x="6" y="6" width="12" height="12" rx="2"/></svg>`;
    }
  }

  function categoryColor(cat) {
    switch (cat) {
      case 'empty_road': return '#54697f';
      case 'combat': return '#c22525';
      case 'treasure': return '#a86608';
      case 'heal': return '#0c7a48';
      case 'event': return '#5f2fb8';
      default: return '#55677e';
    }
  }

  function categoryLabel(cat) {
    return t(`cat.${cat}`);
  }

  // =========================================================================
  // 标准正方体 1~6 号面（1对6、2对5、3对4）三维旋转与展开拓扑引擎
  // =========================================================================
  function getBaseOrientationForBottom(bottomFaceId) {
    switch (bottomFaceId) {
      case 0: return { down: 0, up: 5, north: 1, south: 4, east: 2, west: 3 };
      case 5: return { down: 5, up: 0, north: 1, south: 4, east: 3, west: 2 };
      case 1: return { down: 1, up: 4, north: 5, south: 0, east: 2, west: 3 };
      case 4: return { down: 4, up: 1, north: 0, south: 5, east: 2, west: 3 };
      case 2: return { down: 2, up: 3, north: 1, south: 4, east: 5, west: 0 };
      case 3: return { down: 3, up: 2, north: 1, south: 4, east: 0, west: 5 };
      default: return { down: 0, up: 5, north: 1, south: 4, east: 2, west: 3 };
    }
  }

  function rotateOrientationCW(ori, steps = 1) {
    let cur = { ...ori };
    const norm = ((steps % 4) + 4) % 4;
    for (let i = 0; i < norm; i++) {
      cur = {
        down: cur.down,
        up: cur.up,
        east: cur.north,
        south: cur.east,
        west: cur.south,
        north: cur.west,
      };
    }
    return cur;
  }

  function rollOrientation(ori, dir) {
    switch (dir) {
      case 'north':
        return { down: ori.north, north: ori.up, up: ori.south, south: ori.down, east: ori.east, west: ori.west };
      case 'south':
        return { down: ori.south, south: ori.up, up: ori.north, north: ori.down, east: ori.east, west: ori.west };
      case 'east':
        return { down: ori.east, east: ori.up, up: ori.west, west: ori.down, north: ori.north, south: ori.south };
      case 'west':
        return { down: ori.west, west: ori.up, up: ori.east, east: ori.down, north: ori.north, south: ori.south };
      default:
        return { ...ori };
    }
  }

  function inBounds(r, c) {
    return r >= 0 && r < GRID_SIZE && c >= 0 && c < GRID_SIZE;
  }

  function isCellEmptyForUnfold(board, r, c) {
    return inBounds(r, c) && board[r][c].kind === 'empty';
  }

  function canCompleteSixFaces(unfoldedList, board) {
    if (unfoldedList.length === 6) return true;
    const usedFaces = new Set(unfoldedList.map((u) => u.faceId));
    const usedCells = new Set(unfoldedList.map((u) => `${u.r},${u.c}`));

    for (let i = 0; i < unfoldedList.length; i++) {
      const u = unfoldedList[i];
      for (const dir of DIR_ORDER) {
        const nextFaceId = u.orientation[dir];
        if (usedFaces.has(nextFaceId)) continue;
        const nr = u.r + DIRS[dir].dr;
        const nc = u.c + DIRS[dir].dc;
        const key = `${nr},${nc}`;
        if (!isCellEmptyForUnfold(board, nr, nc) || usedCells.has(key)) continue;

        const nextNode = {
          faceId: nextFaceId,
          r: nr,
          c: nc,
          orientation: rollOrientation(u.orientation, dir),
          parentIndex: i,
          dirFromParent: dir,
        };
        unfoldedList.push(nextNode);
        const ok = canCompleteSixFaces(unfoldedList, board);
        unfoldedList.pop();
        if (ok) return true;
      }
    }
    return false;
  }

  function canAnchorCompleteAnyRotation(r, c, bottomFaceId, board) {
    if (!isCellEmptyForUnfold(board, r, c)) return false;
    const baseOri = getBaseOrientationForBottom(bottomFaceId);
    for (let rot = 0; rot < 4; rot++) {
      const ori = rotateOrientationCW(baseOri, rot);
      const init = [{ faceId: ori.down, r, c, orientation: ori, parentIndex: -1, dirFromParent: null }];
      if (canCompleteSixFaces(init, board)) return true;
    }
    return false;
  }

  // =========================================================================
  // 战斗奖励阶层缩放（伤害结算已由回合制骰子战斗系统接管）
  // =========================================================================
  function scaleRewardForStage(reward, stageIdx) {
    const scale = STAGES[stageIdx].rewardScale;
    return {
      atk: reward.atk ? Math.max(1, Math.round(reward.atk * (stageIdx === 0 ? 1 : 1 + stageIdx * 0.35))) : 0,
      def: reward.def ? Math.max(1, Math.round(reward.def * (stageIdx === 0 ? 1 : 1 + stageIdx * 0.35))) : 0,
      gold: Math.round((reward.gold || 0) * scale),
      hp: Math.round((reward.hp || 0) * scale),
    };
  }

  // =========================================================================
  // 游戏主状态机
  // =========================================================================
  const state = {
    stageIdx: 0,
    hero: { hp: 100, maxHp: 100, atk: 12, def: 4, gold: 0 },
    diceBag: createInitialDiceBag(),
    diceUsed: [false, false, false, false],
    activeDieIdx: 0,

    phase: 'ROLL',
    rolledBottomId: null,
    rotationSteps: 0,
    anchorPos: null,
    unfolded: [],
    unfoldCursorIdx: 0,

    playerPos: { ...START_POS },
    hasMovedThisTurn: false,
    board: [],
    foughtCombats: 0,
    logs: [],
    walkQueue: [],
    isWalking: false,
    activeModalChoices: [],
    modalReopen: null,

    workshopFreeTokens: 0,
    workshopDieIdx: 0,
    workshopSelectedSlot: 0,
    workshopPreviewOnly: false,
  };

  function getActiveDie() {
    return state.diceBag[state.activeDieIdx];
  }

  function getActiveFaceKey(faceId) {
    return getActiveDie().faces[faceId];
  }

  function getActiveFaceTpl(faceId) {
    return FACE_TEMPLATES[getActiveFaceKey(faceId)];
  }

  function getUnusedDiceCount() {
    return state.diceUsed.filter((u) => !u).length;
  }

  function pickFirstUnusedDieIndex() {
    const idx = state.diceUsed.findIndex((u) => !u);
    return idx >= 0 ? idx : 0;
  }

  function cloneDiceBag(bag) {
    return bag.map((d) => ({ ...d, faces: [...d.faces] }));
  }

  function createEmptyBoard() {
    const b = [];
    for (let r = 0; r < GRID_SIZE; r++) {
      const row = [];
      for (let c = 0; c < GRID_SIZE; c++) {
        row.push({
          r, c,
          kind: 'empty',
          faceKey: null,
          faceNum: null,
          dieIdx: null,
          visited: false,
          consumed: false,
          isAnchor: false,
          links: { north: false, east: false, south: false, west: false },
        });
      }
      b.push(row);
    }
    b[START_POS.r][START_POS.c].kind = 'start';
    b[START_POS.r][START_POS.c].visited = true;
    b[BOSS_POS.r][BOSS_POS.c].kind = 'boss';
    return b;
  }

  function addLog(key, params, type = '') {
    state.logs.unshift({ key, params: params || {}, type });
    if (state.logs.length > 40) state.logs.pop();
  }

  let stageStartSnapshot = null;

  function saveStageSnapshot() {
    stageStartSnapshot = {
      stageIdx: state.stageIdx,
      hero: { ...state.hero },
      diceBag: cloneDiceBag(state.diceBag),
    };
  }

  function initStage(stageIdx, fromSnapshot = false) {
    if (fromSnapshot && stageStartSnapshot) {
      state.stageIdx = stageStartSnapshot.stageIdx;
      state.hero = { ...stageStartSnapshot.hero };
      state.diceBag = cloneDiceBag(stageStartSnapshot.diceBag);
    } else {
      state.stageIdx = stageIdx;
      const st = STAGES[stageIdx];
      if (st.entryHeal > 0) {
        state.hero.hp = Math.min(state.hero.maxHp, state.hero.hp + st.entryHeal);
      }
      saveStageSnapshot();
    }

    state.diceUsed = [false, false, false, false];
    state.activeDieIdx = 0;
    state.phase = 'ROLL';
    state.rolledBottomId = null;
    state.rotationSteps = 0;
    state.anchorPos = null;
    state.unfolded = [];
    state.unfoldCursorIdx = 0;
    state.playerPos = { ...START_POS };
    state.hasMovedThisTurn = false;
    state.board = createEmptyBoard();
    state.foughtCombats = 0;
    state.walkQueue = [];
    state.isWalking = false;

    const st = STAGES[state.stageIdx];
    addLog('log.enterStage', { n: state.stageIdx + 1, name: objName(st) }, 'log-gold');
    closeModal();
    renderAll();
  }

  function startNewRun() {
    state.hero = { hp: 100, maxHp: 100, atk: 12, def: 4, gold: 0 };
    state.diceBag = createInitialDiceBag();
    state.logs = [];
    initStage(0, false);
  }

  function triggerCubeAnim(cls) {
    const cubeEl = document.getElementById('cube3d');
    if (!cubeEl) return;
    cubeEl.classList.remove('anim-roll', 'anim-rot-cw', 'anim-rot-ccw');
    void cubeEl.offsetWidth;
    if (cls) cubeEl.classList.add(cls);
  }

  // =========================================================================
  // 阶段 1：投掷当前选中的骰子
  // =========================================================================
  function handleRollDie() {
    if (state.phase !== 'ROLL') return;
    if (state.diceUsed[state.activeDieIdx]) {
      state.activeDieIdx = pickFirstUnusedDieIndex();
      if (state.diceUsed[state.activeDieIdx]) return;
    }

    state.diceUsed[state.activeDieIdx] = true;
    state.rolledBottomId = Math.floor(Math.random() * 6);
    state.rotationSteps = 0;
    state.anchorPos = null;
    state.unfolded = [];
    state.unfoldCursorIdx = 0;

    sfxRoll();
    triggerCubeAnim('anim-roll');

    const die = getActiveDie();
    const bottomNum = state.rolledBottomId + 1;
    const oppNum = 7 - bottomNum;
    const tpl = getActiveFaceTpl(state.rolledBottomId);
    addLog('log.roll', { die: dieTitle(die), num: bottomNum, face: tplShort(tpl), opp: oppNum }, 'log-gold');

    const candidates = getPlacementCandidates();
    const anyValid = candidates.some((c) => c.valid);
    state.phase = 'PLACE';
    renderAll();

    if (!anyValid) {
      setTimeout(() => {
        showEndModal(false, 'end.reasonSpace', {});
      }, 300);
    }
  }

  function getPlacementCandidates() {
    const res = [];
    const { r, c } = state.playerPos;
    for (const dir of DIR_ORDER) {
      const nr = r + DIRS[dir].dr;
      const nc = c + DIRS[dir].dc;
      if (!inBounds(nr, nc)) continue;
      if (state.board[nr][nc].kind !== 'empty') continue;
      const valid = canAnchorCompleteAnyRotation(nr, nc, state.rolledBottomId, state.board);
      res.push({ r: nr, c: nc, dir, valid });
    }
    return res;
  }

  // =========================================================================
  // 阶段 2：放置底面 + 旋转 + 方向键/鼠标交互式展开
  // =========================================================================
  function getCurrentAnchorOrientation() {
    const base = getBaseOrientationForBottom(state.rolledBottomId ?? 0);
    return rotateOrientationCW(base, state.rotationSteps);
  }

  function placeAnchorAt(r, c) {
    if (state.phase !== 'PLACE' && state.phase !== 'UNFOLD') return;
    if (!canAnchorCompleteAnyRotation(r, c, state.rolledBottomId, state.board)) return;

    const base = getBaseOrientationForBottom(state.rolledBottomId);
    for (let offset = 0; offset < 4; offset++) {
      const tryRot = (state.rotationSteps + offset) % 4;
      const ori = rotateOrientationCW(base, tryRot);
      const init = [{ faceId: ori.down, r, c, orientation: ori, parentIndex: -1, dirFromParent: null }];
      if (canCompleteSixFaces(init, state.board)) {
        state.rotationSteps = tryRot;
        state.anchorPos = { r, c };
        state.unfolded = init;
        state.unfoldCursorIdx = 0;
        state.phase = 'UNFOLD';
        sfxFold();
        renderAll();
        return;
      }
    }
  }

  function placeAnchorByDir(dir) {
    if (state.phase !== 'PLACE') return;
    const nr = state.playerPos.r + DIRS[dir].dr;
    const nc = state.playerPos.c + DIRS[dir].dc;
    if (!inBounds(nr, nc)) return;
    placeAnchorAt(nr, nc);
  }

  function rotatePlacedDie(deltaSteps) {
    if (state.phase !== 'UNFOLD' && state.phase !== 'PLACE') return;
    if (state.rolledBottomId === null) return;

    state.rotationSteps = ((state.rotationSteps + deltaSteps) % 4 + 4) % 4;
    sfxRotate();
    triggerCubeAnim(deltaSteps > 0 ? 'anim-rot-cw' : 'anim-rot-ccw');

    if (state.phase === 'UNFOLD' && state.anchorPos && state.unfolded.length > 0) {
      const newRootOri = getCurrentAnchorOrientation();
      const rebuilt = [
        {
          faceId: newRootOri.down,
          r: state.anchorPos.r,
          c: state.anchorPos.c,
          orientation: newRootOri,
          parentIndex: -1,
          dirFromParent: null,
        },
      ];
      for (let i = 1; i < state.unfolded.length; i++) {
        const prevNode = state.unfolded[i];
        const parent = rebuilt[prevNode.parentIndex];
        const dir = prevNode.dirFromParent;
        const nextOri = rollOrientation(parent.orientation, dir);
        rebuilt.push({
          faceId: nextOri.down,
          r: prevNode.r,
          c: prevNode.c,
          orientation: nextOri,
          parentIndex: prevNode.parentIndex,
          dirFromParent: dir,
        });
      }
      state.unfolded = rebuilt;
    }
    renderAll();
  }

  function handleArrowUnfold(dir) {
    if (state.phase !== 'UNFOLD' || state.unfolded.length === 0) return;

    const curIdx = Math.min(state.unfoldCursorIdx, state.unfolded.length - 1);
    const cur = state.unfolded[curIdx];
    const nr = cur.r + DIRS[dir].dr;
    const nc = cur.c + DIRS[dir].dc;

    const existingIdx = state.unfolded.findIndex((u) => u.r === nr && u.c === nc);
    if (existingIdx !== -1) {
      state.unfoldCursorIdx = existingIdx;
      sfxRotate();
      renderAll();
      return;
    }

    if (state.unfolded.length >= 6) return;

    const usedFaces = new Set(state.unfolded.map((u) => u.faceId));
    const usedCells = new Set(state.unfolded.map((u) => `${u.r},${u.c}`));
    const nextFaceId = cur.orientation[dir];

    if (
      !usedFaces.has(nextFaceId) &&
      isCellEmptyForUnfold(state.board, nr, nc) &&
      !usedCells.has(`${nr},${nc}`)
    ) {
      const nextOri = rollOrientation(cur.orientation, dir);
      const nextNode = {
        faceId: nextFaceId,
        r: nr,
        c: nc,
        orientation: nextOri,
        parentIndex: curIdx,
        dirFromParent: dir,
      };
      if (canCompleteSixFaces([...state.unfolded, nextNode], state.board)) {
        state.unfolded.push(nextNode);
        state.unfoldCursorIdx = state.unfolded.length - 1;
        sfxFold();
        renderAll();
        return;
      }
    }

    const allGhosts = Array.from(getGhostUnfoldMap().values()).filter(
      (g) => g.completable && g.dirFromParent === dir
    );
    if (allGhosts.length === 1) {
      const g = allGhosts[0];
      state.unfolded.push({
        faceId: g.faceId,
        r: g.r,
        c: g.c,
        orientation: g.orientation,
        parentIndex: g.parentIndex,
        dirFromParent: g.dirFromParent,
      });
      state.unfoldCursorIdx = state.unfolded.length - 1;
      sfxFold();
      renderAll();
    }
  }

  function getGhostUnfoldMap() {
    const map = new Map();
    if (state.phase !== 'UNFOLD' || state.unfolded.length === 0 || state.unfolded.length >= 6) {
      return map;
    }

    const usedFaces = new Set(state.unfolded.map((u) => u.faceId));
    const usedCells = new Set(state.unfolded.map((u) => `${u.r},${u.c}`));

    const order = [];
    const curIdx = Math.min(state.unfoldCursorIdx, state.unfolded.length - 1);
    order.push(curIdx);
    for (let i = 0; i < state.unfolded.length; i++) {
      if (i !== curIdx) order.push(i);
    }

    for (const pIdx of order) {
      const u = state.unfolded[pIdx];
      for (const dir of DIR_ORDER) {
        const nextFaceId = u.orientation[dir];
        if (usedFaces.has(nextFaceId)) continue;
        const nr = u.r + DIRS[dir].dr;
        const nc = u.c + DIRS[dir].dc;
        const key = `${nr},${nc}`;
        if (!isCellEmptyForUnfold(state.board, nr, nc) || usedCells.has(key)) continue;

        const nextOri = rollOrientation(u.orientation, dir);
        const nextNode = {
          faceId: nextFaceId,
          r: nr,
          c: nc,
          orientation: nextOri,
          parentIndex: pIdx,
          dirFromParent: dir,
        };
        const completable = canCompleteSixFaces([...state.unfolded, nextNode], state.board);

        const existing = map.get(key);
        if (!existing || (!existing.completable && completable)) {
          map.set(key, { ...nextNode, completable });
        }
      }
    }
    return map;
  }

  function isUnfoldedLeaf(index) {
    if (index <= 0 || index >= state.unfolded.length) return false;
    return !state.unfolded.some((u) => u.parentIndex === index);
  }

  function removeUnfoldedLeaf(index) {
    if (!isUnfoldedLeaf(index)) return;
    const parentIdx = state.unfolded[index].parentIndex;
    state.unfolded.splice(index, 1);
    for (let i = 0; i < state.unfolded.length; i++) {
      if (state.unfolded[i].parentIndex > index) {
        state.unfolded[i].parentIndex -= 1;
      }
    }
    state.unfoldCursorIdx = Math.max(0, Math.min(parentIdx, state.unfolded.length - 1));
    sfxFold();
    renderAll();
  }

  function undoLastUnfoldStep() {
    if (state.phase !== 'UNFOLD') return;
    if (state.unfolded.length > 1) {
      const removed = state.unfolded.pop();
      state.unfoldCursorIdx = Math.max(0, Math.min(removed.parentIndex, state.unfolded.length - 1));
      sfxFold();
      renderAll();
    } else {
      state.anchorPos = null;
      state.unfolded = [];
      state.unfoldCursorIdx = 0;
      state.phase = 'PLACE';
      renderAll();
    }
  }

  function resetUnfoldToAnchor() {
    if (state.phase !== 'UNFOLD' || state.unfolded.length <= 1) return;
    state.unfolded = [state.unfolded[0]];
    state.unfoldCursorIdx = 0;
    sfxFold();
    renderAll();
  }

  function reselectAnchor() {
    if (state.phase !== 'UNFOLD') return;
    state.anchorPos = null;
    state.unfolded = [];
    state.unfoldCursorIdx = 0;
    state.phase = 'PLACE';
    renderAll();
  }

  function isPassableKind(kind) {
    return kind === 'start' || kind === 'road' || kind === 'boss';
  }

  // 所有正交相邻道路格自动互连（不局限于骰子展开顺序）
  function rebuildAllAdjacentLinks() {
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const cell = state.board[r][c];
        cell.links = { north: false, east: false, south: false, west: false };
        if (!isPassableKind(cell.kind)) continue;
        for (const dir of DIR_ORDER) {
          const nr = r + DIRS[dir].dr;
          const nc = c + DIRS[dir].dc;
          if (inBounds(nr, nc) && isPassableKind(state.board[nr][nc].kind)) {
            cell.links[dir] = true;
          }
        }
      }
    }
  }

  function confirmUnfoldedRoad() {
    if (state.phase !== 'UNFOLD' || state.unfolded.length !== 6) return;

    const die = getActiveDie();
    for (let i = 0; i < state.unfolded.length; i++) {
      const u = state.unfolded[i];
      const cell = state.board[u.r][u.c];
      cell.kind = 'road';
      cell.faceKey = die.faces[u.faceId];
      cell.faceNum = u.faceId + 1;
      cell.dieIdx = state.activeDieIdx;
      cell.visited = false;
      cell.consumed = false;
      cell.isAnchor = i === 0;
    }

    rebuildAllAdjacentLinks();

    state.unfolded = [];
    state.anchorPos = null;
    state.hasMovedThisTurn = false;
    state.phase = 'MOVE';
    sfxGood();
    addLog('log.roadDone', {});
    renderAll();
  }

  // =========================================================================
  // 阶段 3：单向移动（全相邻连通 + 方向键单步 + 鼠标智能寻路）
  // =========================================================================
  function estimateCellStepCost(cell) {
    if (cell.kind !== 'road' || !cell.faceKey) return 1;
    const tpl = FACE_TEMPLATES[cell.faceKey];
    if (tpl && tpl.category === 'combat') {
      // 回合制战斗的粗略威胁代价：意图骰攻击面的平均伤害
      const prof = ENEMY_BATTLE_PROFILES[cell.faceKey];
      const atkFaces = prof.dieFaces.filter((f) => f.kind === 'atk');
      const avgAtk = atkFaces.reduce((s, f) => s + f.v, 0) / Math.max(1, atkFaces.length);
      return Math.round(avgAtk * 80) + 1;
    }
    return 1;
  }

  function getReachableForwardPaths() {
    const paths = new Map();
    const bestCost = new Map();
    if (state.phase !== 'MOVE') return paths;

    const startKey = `${state.playerPos.r},${state.playerPos.c}`;
    bestCost.set(startKey, 0);
    const pq = [{ r: state.playerPos.r, c: state.playerPos.c, cost: 0, path: [] }];

    while (pq.length > 0) {
      pq.sort((a, b) => a.cost - b.cost);
      const cur = pq.shift();
      const curKey = `${cur.r},${cur.c}`;
      if (cur.cost > (bestCost.get(curKey) ?? Infinity)) continue;

      const cell = state.board[cur.r][cur.c];
      for (const dir of DIR_ORDER) {
        if (!cell.links[dir]) continue;
        const nr = cur.r + DIRS[dir].dr;
        const nc = cur.c + DIRS[dir].dc;
        const key = `${nr},${nc}`;
        const nextCell = state.board[nr][nc];

        if (nextCell.kind === 'boss') {
          const nextCost = cur.cost + 1;
          if (nextCost < (bestCost.get(key) ?? Infinity)) {
            bestCost.set(key, nextCost);
            paths.set(key, [...cur.path, { r: nr, c: nc }]);
          }
        } else if (nextCell.kind === 'road' && !nextCell.visited) {
          const nextCost = cur.cost + estimateCellStepCost(nextCell);
          if (nextCost < (bestCost.get(key) ?? Infinity)) {
            bestCost.set(key, nextCost);
            const nextPath = [...cur.path, { r: nr, c: nc }];
            paths.set(key, nextPath);
            pq.push({ r: nr, c: nc, cost: nextCost, path: nextPath });
          }
        }
      }
    }
    return paths;
  }

  function handleArrowMove(dir) {
    if (state.phase !== 'MOVE' || state.isWalking) return;
    const curCell = state.board[state.playerPos.r][state.playerPos.c];
    if (!curCell.links[dir]) return;
    const nr = state.playerPos.r + DIRS[dir].dr;
    const nc = state.playerPos.c + DIRS[dir].dc;
    const target = state.board[nr][nc];
    if (target.kind === 'boss' || (target.kind === 'road' && !target.visited)) {
      state.walkQueue = [{ r: nr, c: nc }];
      processNextWalkStep();
    }
  }

  function handleMoveTargetClick(r, c) {
    if (state.phase !== 'MOVE' || state.isWalking) return;
    const paths = getReachableForwardPaths();
    const path = paths.get(`${r},${c}`);
    if (!path || path.length === 0) return;

    state.walkQueue = [...path];
    processNextWalkStep();
  }

  function processNextWalkStep() {
    if (state.walkQueue.length === 0) {
      state.isWalking = false;
      renderAll();
      return;
    }

    state.isWalking = true;
    const step = state.walkQueue.shift();
    const targetCell = state.board[step.r][step.c];

    if (targetCell.kind === 'boss') {
      state.walkQueue = [];
      state.isWalking = false;
      state.playerPos = { r: step.r, c: step.c };
      triggerBossBattle();
      return;
    }

    state.playerPos = { r: step.r, c: step.c };
    state.hasMovedThisTurn = true;
    targetCell.visited = true;

    if (!targetCell.consumed && targetCell.faceKey) {
      targetCell.consumed = true;
      const shouldPauseQueue = resolveRoadTileEffect(targetCell.faceKey);
      renderAll();
      if (shouldPauseQueue) {
        state.isWalking = false;
        return;
      }
    } else {
      sfxFold();
      renderAll();
    }

    if (state.walkQueue.length > 0) {
      setTimeout(processNextWalkStep, 145);
    } else {
      state.isWalking = false;
      renderAll();
    }
  }

  function resolveRoadTileEffect(faceKey) {
    const tpl = FACE_TEMPLATES[faceKey];
    if (!tpl || tpl.category === 'empty_road') {
      playTone(420, 0.04, 'sine', 0.03, 460);
      return false;
    }

    if (tpl.category === 'combat') {
      // 企画書準拠：踏入敌格进入回合制骰子战斗（替代旧的魔塔自动结算）
      const reward = scaleRewardForStage(tpl.reward, state.stageIdx);
      state.foughtCombats += 1;
      const hpBefore = state.hero.hp;
      startBattle({
        kind: 'mob',
        faceKey,
        onVictory: () => {
          state.hero.atk += reward.atk;
          state.hero.def += reward.def;
          state.hero.gold += reward.gold;
          if (reward.hp > 0) {
            state.hero.hp = Math.min(state.hero.maxHp, state.hero.hp + reward.hp);
          }
          const gains = [];
          if (reward.atk) gains.push(`+${reward.atk} ATK`);
          if (reward.def) gains.push(`+${reward.def} DEF`);
          if (reward.hp) gains.push(`+${reward.hp} HP`);
          if (reward.gold) gains.push(`+${reward.gold} ${t('panel.goldUnit')}`);
          addLog('log.combatWin', {
            name: tplName(tpl),
            loss: Math.max(0, hpBefore - state.hero.hp),
            gains: gains.join(' / '),
          }, 'log-combat');
          renderAll();
          if (tpl.triggersEvent) {
            showMysteryEventModal(1);
          } else if (state.walkQueue.length > 0 && state.phase === 'MOVE') {
            setTimeout(processNextWalkStep, 220);
          }
        },
        onDefeat: () => {
          showEndModal(false, 'end.reasonCombat', { name: tplName(tpl), loss: hpBefore });
        },
      });
      return true;
    }

    if (tpl.category === 'heal') {
      sfxGood();
      if (tpl.key === 'heal_sacred') {
        state.hero.maxHp += tpl.bonusMaxHp;
        const before = state.hero.hp;
        state.hero.hp = Math.min(state.hero.maxHp, state.hero.hp + tpl.healAmount);
        addLog('log.healSacred', { name: tplName(tpl), bonus: tpl.bonusMaxHp, heal: state.hero.hp - before }, 'log-good');
      } else {
        const raw = state.hero.hp + tpl.healAmount;
        if (raw >= state.hero.maxHp) {
          state.hero.maxHp += tpl.bonusMaxHp;
          state.hero.hp = Math.min(state.hero.maxHp, raw);
          addLog('log.healMax', { name: tplName(tpl), bonus: tpl.bonusMaxHp }, 'log-good');
        } else {
          state.hero.hp = raw;
          addLog('log.healNormal', { name: tplName(tpl), heal: tpl.healAmount }, 'log-good');
        }
      }
      return false;
    }

    if (tpl.category === 'treasure') {
      sfxGood();
      showTreasureModal(tpl.tier || 1);
      return true;
    }

    if (tpl.category === 'event') {
      sfxGood();
      showMysteryEventModal(tpl.tier || 1);
      return true;
    }

    return false;
  }

  function countRemainingAvoidedCombats() {
    const reachable = new Set();
    const queue = [{ r: state.playerPos.r, c: state.playerPos.c }];
    const seen = new Set([`${state.playerPos.r},${state.playerPos.c}`]);
    while (queue.length > 0) {
      const cur = queue.shift();
      const cell = state.board[cur.r][cur.c];
      for (const dir of DIR_ORDER) {
        if (!cell.links[dir]) continue;
        const nr = cur.r + DIRS[dir].dr;
        const nc = cur.c + DIRS[dir].dc;
        const k = `${nr},${nc}`;
        if (seen.has(k)) continue;
        const ncCell = state.board[nr][nc];
        if (ncCell.kind === 'road' && !ncCell.visited) {
          reachable.add(k);
          seen.add(k);
          queue.push({ r: nr, c: nc });
        }
      }
    }

    let avoided = 0;
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const cell = state.board[r][c];
        if (
          cell.kind === 'road' &&
          !cell.visited &&
          FACE_TEMPLATES[cell.faceKey].category === 'combat' &&
          !reachable.has(`${r},${c}`)
        ) {
          avoided += 1;
        }
      }
    }
    return avoided;
  }

  function hasEmptyGridNeighbor(r, c) {
    for (const dir of DIR_ORDER) {
      const nr = r + DIRS[dir].dr;
      const nc = c + DIRS[dir].dc;
      if (inBounds(nr, nc) && state.board[nr][nc].kind === 'empty') return true;
    }
    return false;
  }

  function isAdjacentToBoss(r, c) {
    return Math.abs(r - BOSS_POS.r) + Math.abs(c - BOSS_POS.c) === 1;
  }

  function minStepsToBossNeighbor(r, c) {
    const manhattanToBoss = Math.abs(BOSS_POS.r - r) + Math.abs(BOSS_POS.c - c);
    return Math.max(0, manhattanToBoss - 1);
  }

  function endMovementTurn() {
    if (state.phase !== 'MOVE' || !state.hasMovedThisTurn) return;

    if (isAdjacentToBoss(state.playerPos.r, state.playerPos.c)) {
      triggerBossBattle();
      return;
    }

    if (getUnusedDiceCount() <= 0) {
      const distLeft = minStepsToBossNeighbor(state.playerPos.r, state.playerPos.c);
      const avoided = countRemainingAvoidedCombats();
      showEndModal(false, 'end.reasonDice', {
        steps: distLeft,
        fought: state.foughtCombats,
        avoided,
      });
      return;
    }

    state.activeDieIdx = pickFirstUnusedDieIndex();
    state.phase = 'ROLL';
    state.rolledBottomId = null;
    addLog('log.endTurn', { die: dieTitle(getActiveDie()) });
    renderAll();
  }

  // =========================================================================
  // 弹窗系统
  // =========================================================================
  const modalBackdrop = document.getElementById('modalBackdrop');
  const modalDialog = document.getElementById('modalDialog');

  function openModal(html, choiceCallbacks = [], reopenFn = null) {
    state.activeModalChoices = choiceCallbacks;
    state.modalReopen = reopenFn;
    modalDialog.innerHTML = html;
    modalBackdrop.classList.remove('hidden');
  }

  function closeModal() {
    state.activeModalChoices = [];
    state.modalReopen = null;
    modalBackdrop.classList.add('hidden');
    modalDialog.innerHTML = '';
  }

  function resumeAfterEventModal() {
    closeModal();
    renderAll();
    if (state.walkQueue.length > 0 && state.phase === 'MOVE') {
      setTimeout(processNextWalkStep, 150);
    }
  }

  function showTreasureModal(tier) {
    const s = state.stageIdx;
    const atkGain = (tier === 2 ? 6 : 4) + s;
    const defGain = (tier === 2 ? 6 : 4) + s;
    const hpGain = (tier === 2 ? 40 : 28) + s * 6;

    const pickAtk = () => {
      state.hero.atk += atkGain;
      addLog('log.treasureAtk', { v: atkGain }, 'log-gold');
      sfxGood();
      resumeAfterEventModal();
    };
    const pickDef = () => {
      state.hero.def += defGain;
      addLog('log.treasureDef', { v: defGain }, 'log-gold');
      sfxGood();
      resumeAfterEventModal();
    };
    const pickHp = () => {
      state.hero.maxHp += hpGain;
      state.hero.hp += hpGain;
      addLog('log.treasureHp', { v: hpGain }, 'log-gold');
      sfxGood();
      resumeAfterEventModal();
    };

    openModal(
      `
      <h2 class="modal-title">${t(tier === 2 ? 'modal.treasureTitle2' : 'modal.treasureTitle1')}</h2>
      <p class="modal-sub">${t('modal.treasureSub')}</p>
      <div class="choice-grid">
        <div class="choice-card" id="trOptAtk">
          <div>
            <h3>${t('modal.trAtk')}</h3>
            <p>${t('modal.trAtkDesc')}</p>
          </div>
          <span class="badge badge-ok">${t('modal.trAtkGain', { v: atkGain })}</span>
        </div>
        <div class="choice-card" id="trOptDef">
          <div>
            <h3>${t('modal.trDef')}</h3>
            <p>${t('modal.trDefDesc')}</p>
          </div>
          <span class="badge badge-accent">${t('modal.trDefGain', { v: defGain })}</span>
        </div>
        <div class="choice-card" id="trOptHp">
          <div>
            <h3>${t('modal.trHp')}</h3>
            <p>${t('modal.trHpDesc')}</p>
          </div>
          <span class="badge badge-gold">${t('modal.trHpGain', { v: hpGain })}</span>
        </div>
      </div>
    `,
      [pickAtk, pickDef, pickHp],
      () => showTreasureModal(tier)
    );

    document.getElementById('trOptAtk').onclick = pickAtk;
    document.getElementById('trOptDef').onclick = pickDef;
    document.getElementById('trOptHp').onclick = pickHp;
  }

  function showMysteryEventModal(tier, forcedKind) {
    const kind = forcedKind !== undefined ? forcedKind : Math.floor(Math.random() * 2);
    if (kind === 0) {
      const cost = 15;
      const canBuy = state.hero.gold >= cost;
      const opt1 = canBuy
        ? () => {
            state.hero.gold -= cost;
            state.hero.atk += 3;
            state.hero.def += 2;
            addLog('log.smithBuy', { cost, atk: 3, def: 2 }, 'log-event');
            sfxGood();
            resumeAfterEventModal();
          }
        : null;
      const opt2 = () => {
        state.hero.atk += 2;
        state.hero.def += 1;
        state.hero.gold += 10;
        addLog('log.smithFree', { atk: 2, def: 1, gold: 10 }, 'log-event');
        sfxGood();
        resumeAfterEventModal();
      };

      openModal(
        `
        <h2 class="modal-title">${t('modal.smithTitle')}</h2>
        <p class="modal-sub">${t('modal.smithSub', { gold: state.hero.gold })}</p>
        <div class="choice-grid">
          <div class="choice-card ${canBuy ? '' : 'disabled'}" id="evSmithBuy">
            <div>
              <h3>${t('modal.smithOpt1', { cost })}</h3>
              <p>${t('modal.smithOpt1Desc')}</p>
            </div>
            <span class="badge badge-gold">${t('modal.smithOpt1Gain', { atk: 3, def: 2 })}</span>
          </div>
          <div class="choice-card" id="evSmithFree">
            <div>
              <h3>${t('modal.smithOpt2')}</h3>
              <p>${t('modal.smithOpt2Desc')}</p>
            </div>
            <span class="badge badge-ok">${t('modal.smithOpt2Gain', { atk: 2, def: 1, gold: 10 })}</span>
          </div>
        </div>
      `,
        [opt1, opt2],
        () => showMysteryEventModal(tier, 0)
      );
      if (opt1) document.getElementById('evSmithBuy').onclick = opt1;
      document.getElementById('evSmithFree').onclick = opt2;
    } else {
      const hpCost = 16;
      const canSacrifice = state.hero.hp > hpCost + 5;
      const opt1 = canSacrifice
        ? () => {
            state.hero.hp -= hpCost;
            state.hero.atk += 3;
            state.hero.def += 2;
            addLog('log.altarBlood', { cost: hpCost, atk: 3, def: 2 }, 'log-event');
            sfxGood();
            resumeAfterEventModal();
          }
        : null;
      const opt2 = () => {
        state.hero.hp = Math.min(state.hero.maxHp, state.hero.hp + 22);
        state.hero.gold += 12;
        addLog('log.altarPray', { gold: 12 }, 'log-event');
        sfxGood();
        resumeAfterEventModal();
      };

      openModal(
        `
        <h2 class="modal-title">${t('modal.altarTitle')}</h2>
        <p class="modal-sub">${t('modal.altarSub', { hp: state.hero.hp })}</p>
        <div class="choice-grid">
          <div class="choice-card ${canSacrifice ? '' : 'disabled'}" id="evAltarBlood">
            <div>
              <h3>${t('modal.altarOpt1', { cost: hpCost })}</h3>
              <p>${t('modal.altarOpt1Desc', { need: hpCost + 5 })}</p>
            </div>
            <span class="badge badge-danger">${t('modal.altarOpt1Gain', { cost: hpCost, atk: 3, def: 2 })}</span>
          </div>
          <div class="choice-card" id="evAltarPray">
            <div>
              <h3>${t('modal.altarOpt2')}</h3>
              <p>${t('modal.altarOpt2Desc')}</p>
            </div>
            <span class="badge badge-ok">${t('modal.altarOpt2Gain', { heal: 22, gold: 12 })}</span>
          </div>
        </div>
      `,
        [opt1, opt2],
        () => showMysteryEventModal(tier, 1)
      );
      if (opt1) document.getElementById('evAltarBlood').onclick = opt1;
      document.getElementById('evAltarPray').onclick = opt2;
    }
  }

  function triggerBossBattle() {
    if (state.battle) return;
    const st = STAGES[state.stageIdx];
    const boss = st.boss;
    const hpBefore = state.hero.hp;
    startBattle({
      kind: 'boss',
      onVictory: () => {
        state.hero.gold += st.clearGold;
        addLog('log.bossWin', {
          name: objName(boss),
          loss: Math.max(0, hpBefore - state.hero.hp),
          gold: st.clearGold,
        }, 'log-gold');
        renderAll();
        showBossVictoryModal();
      },
      onDefeat: () => {
        addLog('log.bossLose', { name: objName(boss), loss: hpBefore, hp: hpBefore }, 'log-combat');
        showEndModal(false, 'end.reasonCombat', { name: objName(boss), loss: hpBefore });
      },
    });
  }

  function showBossVictoryModal() {
    const st = STAGES[state.stageIdx];
    const boss = st.boss;
    const isFinalStage = state.stageIdx >= STAGES.length - 1;

    openModal(
      `
      <h2 class="modal-title">${t('modal.bossWin', { name: objName(boss) })}</h2>
      <p class="modal-sub">${isJa() && boss.descJa ? boss.descJa : boss.desc}</p>
      <p class="modal-sub" style="margin-bottom:4px;">
        ${isFinalStage ? t('modal.winNoteFinal') : t('modal.winNoteNext', { gold: st.clearGold })}
      </p>
      <div class="modal-footer">
        ${
          isFinalStage
            ? `<button class="btn btn-primary" id="btnBossAllClear">${t('modal.playAgain')}</button>`
            : `<button class="btn btn-primary" id="btnEnterWorkshop">${t('modal.toWorkshop')}</button>`
        }
      </div>
    `,
      [],
      () => showBossVictoryModal()
    );

    if (isFinalStage) {
      document.getElementById('btnBossAllClear').onclick = () => startNewRun();
    } else {
      document.getElementById('btnEnterWorkshop').onclick = () => {
        state.workshopFreeTokens = 1;
        state.workshopPreviewOnly = false;
        state.workshopDieIdx = 0;
        state.workshopSelectedSlot = 0;
        openDiceWorkshopModal();
      };
    }
  }
  function showEndModal(victory, reasonKey, reasonParams) {
    state.phase = 'ENDED';
    openModal(
      `
      <h2 class="modal-title">${t('end.title')}</h2>
      <p class="modal-sub">${t(reasonKey, reasonParams)}</p>
      <div class="modal-footer">
        <button class="btn btn-ghost" id="btnEndRetryStage">${t('modal.retryStage')}</button>
        <button class="btn btn-primary" id="btnEndNewRun">${t('modal.newRun')}</button>
      </div>
    `,
      [],
      () => showEndModal(victory, reasonKey, reasonParams)
    );
    document.getElementById('btnEndRetryStage').onclick = () => initStage(state.stageIdx, true);
    document.getElementById('btnEndNewRun').onclick = () => startNewRun();
  }

  // =========================================================================
  // 回合制骰子战斗系统（企画書準拠：共通4ダイス一斉ロール × 敵インテントダイス）
  // =========================================================================
  // state.battle 非空时屏蔽地图输入，战斗覆盖层接管交互
  // battle = {
  //   kind, faceKey, enemy:{name,hp,maxHp,icon,dieFaces,atkBuff},
  //   round, heroShield, enemyShield, dice:[{dieIdx,faceId,used}], enemyFaceId,
  //   selected, log[], phase:'player'|'won'|'lost', onVictory, onDefeat
  // }

  function battleAtkBonus() {
    return Math.max(0, Math.floor((state.hero.atk - 10) / 4));
  }

  function battleDefReduction() {
    return Math.floor(state.hero.def / 3);
  }

  function battleLog(key, params, cls) {
    state.battle.log.unshift({ key, params: params || {}, cls: cls || '' });
    if (state.battle.log.length > 30) state.battle.log.pop();
  }

  function getEnemyIntentFace() {
    const b = state.battle;
    return b.enemy.dieFaces[b.enemyFaceId];
  }

  function intentFaceText(face) {
    if (face.kind === 'atk') return t('bt.intentAtk', { v: face.v + (state.battle.enemy.atkBuff || 0) });
    if (face.kind === 'def') return t('bt.intentDef', { v: face.v });
    return t('bt.intentBuff', { v: face.v });
  }

  function startBattle(cfg) {
    const stageIdx = state.stageIdx;
    const scale = STAGES[stageIdx].enemyScale;
    let enemy;
    if (cfg.kind === 'boss') {
      const st = STAGES[stageIdx];
      enemy = {
        name: objName(st.boss),
        hp: st.boss.hp,
        maxHp: st.boss.hp,
        icon: 'boss',
        dieFaces: BOSS_BATTLE_PROFILES[Math.min(stageIdx, BOSS_BATTLE_PROFILES.length - 1)].dieFaces,
        atkBuff: 0,
      };
    } else {
      const tpl = FACE_TEMPLATES[cfg.faceKey];
      const prof = ENEMY_BATTLE_PROFILES[cfg.faceKey];
      const hp = Math.round(prof.baseHp * scale);
      const dmgScale = 1 + stageIdx * 0.45;
      enemy = {
        name: tplName(tpl),
        hp,
        maxHp: hp,
        icon: tpl.icon,
        dieFaces: prof.dieFaces.map((f) => ({
          kind: f.kind,
          v: f.kind === 'atk' ? Math.round(f.v * dmgScale) : f.v,
        })),
        atkBuff: 0,
      };
    }

    state.battle = {
      kind: cfg.kind,
      faceKey: cfg.faceKey || null,
      enemy,
      round: 1,
      heroShield: 0,
      enemyShield: 0,
      dice: [],
      enemyFaceId: 0,
      selected: null,
      log: [],
      phase: 'player',
      triggersEvent: cfg.triggersEvent || false,
      onVictory: cfg.onVictory || null,
      onDefeat: cfg.onDefeat || null,
    };

    closeModal();
    sfxCombat();
    battleLog('bt.logStart', { name: enemy.name }, 'bl-warn');
    rollBattleRound(true);
    document.getElementById('battleOverlay').classList.remove('hidden');
    renderBattle();
  }

  function rollBattleRound(isFirst = false) {
    const b = state.battle;
    b.heroShield = 0; // 己方护盾在己方回合开始时清零（StS式）
    b.selected = null;
    // 共通4ダイス一斉ロール
    b.dice = state.diceBag.map((d, i) => ({
      dieIdx: i,
      faceId: Math.floor(Math.random() * 6),
      used: false,
    }));
    // 敵インテントダイス同時ロール
    b.enemyFaceId = Math.floor(Math.random() * 6);
    b.justRolled = true; // 触发托盘骰子翻滚动效
    b.intentSpin = true; // 敌意图骰同时旋转
    if (!isFirst) {
      battleLog('bt.logRound', { n: b.round }, '');
    }
  }

  // —— 玩家操作：2-step（选骰 → 选目标） ——
  function handleTrayDieClick(i) {
    const b = state.battle;
    if (!b || b.phase !== 'player') return;
    const die = b.dice[i];
    if (!die || die.used) return;

    // 若已选中重掷/翻面且目标是托盘骰：作为干预目标
    if (b.selected !== null && b.selected !== i) {
      const selEff = getDieBattleEffect(b.dice[b.selected]);
      if (selEff && (selEff.type === 'reroll' || selEff.type === 'flip')) {
        applyInterventionOnPlayerDie(i);
        return;
      }
    }

    if (b.selected === i) {
      b.selected = null; // 再点取消
      renderBattle();
      return;
    }

    const eff = getDieBattleEffect(die);
    if (!eff) return;

    if (eff.type === 'defend' || eff.type === 'heal') {
      executeSelfEffect(i);
    } else {
      // attack/hybrid/reroll/flip 需要第二步选择目标
      b.selected = i;
      sfxRotate();
      renderBattle();
    }
  }

  function getDieBattleEffect(die) {
    const faceKey = state.diceBag[die.dieIdx].faces[die.faceId];
    return { ...FACE_BATTLE_EFFECTS[faceKey], faceKey, faceNum: die.faceId + 1, dieIdx: die.dieIdx };
  }

  function executeSelfEffect(i) {
    const b = state.battle;
    const die = b.dice[i];
    const eff = getDieBattleEffect(die);
    die.used = true;
    b.selected = null;

    if (eff.type === 'defend') {
      b.heroShield += eff.shield;
      sfxGood();
      battleLog('bt.logDefend', { v: eff.shield, num: eff.faceNum }, 'bl-good');
    } else if (eff.type === 'heal') {
      const before = state.hero.hp;
      state.hero.hp = Math.min(state.hero.maxHp, state.hero.hp + eff.heal);
      sfxGood();
      battleLog('bt.logHeal', { v: state.hero.hp - before, num: eff.faceNum }, 'bl-good');
    }
    renderBattle();
  }

  function executeAttackOnEnemy() {
    const b = state.battle;
    if (!b || b.phase !== 'player' || b.selected === null) return;
    const die = b.dice[b.selected];
    const eff = getDieBattleEffect(die);
    if (eff.type !== 'attack' && eff.type !== 'hybrid') return;

    die.used = true;
    b.selected = null;

    let dmg = eff.dmg + battleAtkBonus();
    const absorbed = Math.min(b.enemyShield, dmg);
    b.enemyShield -= absorbed;
    const dealt = dmg - absorbed;
    b.enemy.hp = Math.max(0, b.enemy.hp - dealt);
    b.enemyHit = true; // 敌方受击抖动
    sfxCombat();

    if (eff.type === 'hybrid') {
      b.heroShield += eff.shield;
      battleLog('bt.logHybrid', { num: eff.faceNum, dmg: dealt, shield: eff.shield }, 'bl-hit');
    } else {
      battleLog('bt.logAttack', { num: eff.faceNum, dmg: dealt, absorbed }, 'bl-hit');
    }

    if (b.enemy.hp <= 0) {
      winBattle();
    }
    renderBattle();
  }

  function applyInterventionOnEnemyDie() {
    const b = state.battle;
    if (!b || b.phase !== 'player' || b.selected === null) return;
    const die = b.dice[b.selected];
    const eff = getDieBattleEffect(die);
    if (eff.type !== 'reroll' && eff.type !== 'flip') return;

    die.used = true;
    b.selected = null;

    const beforeNum = b.enemyFaceId + 1;
    if (eff.type === 'reroll') {
      b.enemyFaceId = Math.floor(Math.random() * 6);
      sfxRoll();
      battleLog('bt.logRerollEnemy', { before: beforeNum, after: b.enemyFaceId + 1 }, 'bl-good');
    } else {
      b.enemyFaceId = CUBE_SLOT_META[b.enemyFaceId].oppId;
      sfxRotate();
      battleLog('bt.logFlipEnemy', { before: beforeNum, after: b.enemyFaceId + 1 }, 'bl-good');
    }
    b.intentSpin = true; // 干预后敌骰旋转反馈
    renderBattle();
  }

  function applyInterventionOnPlayerDie(targetIdx) {
    const b = state.battle;
    if (!b || b.phase !== 'player' || b.selected === null) return;
    const srcDie = b.dice[b.selected];
    const eff = getDieBattleEffect(srcDie);
    if (eff.type !== 'reroll' && eff.type !== 'flip') return;
    const target = b.dice[targetIdx];
    if (!target || target.used) return;

    srcDie.used = true;
    b.selected = null;

    const beforeNum = target.faceId + 1;
    if (eff.type === 'reroll') {
      target.faceId = Math.floor(Math.random() * 6);
      sfxRoll();
      battleLog('bt.logRerollSelf', { before: beforeNum, after: target.faceId + 1 }, 'bl-good');
    } else {
      target.faceId = CUBE_SLOT_META[target.faceId].oppId;
      sfxRotate();
      battleLog('bt.logFlipSelf', { before: beforeNum, after: target.faceId + 1 }, 'bl-good');
    }
    renderBattle();
  }

  function endPlayerTurn() {
    const b = state.battle;
    if (!b || b.phase !== 'player') return;
    b.selected = null;
    b.enemyShield = 0; // 敌方护盾在其行动开始时清零（覆盖的是刚过去的玩家回合）

    // 敌方执行意图骰
    const face = getEnemyIntentFace();
    const faceNum = b.enemyFaceId + 1;
    if (face.kind === 'atk') {
      const raw = face.v + (b.enemy.atkBuff || 0);
      const reduced = Math.max(0, raw - battleDefReduction());
      const absorbed = Math.min(b.heroShield, reduced);
      b.heroShield -= absorbed;
      const hpLoss = reduced - absorbed;
      state.hero.hp = Math.max(0, state.hero.hp - hpLoss);
      if (hpLoss > 0) b.heroHit = true; // 勇者受击抖动
      sfxCombat();
      battleLog('bt.logEnemyAtk', { num: faceNum, raw, absorbed, loss: hpLoss }, hpLoss > 0 ? 'bl-warn' : 'bl-good');
    } else if (face.kind === 'def') {
      b.enemyShield += face.v;
      battleLog('bt.logEnemyDef', { num: faceNum, v: face.v }, '');
    } else {
      b.enemy.atkBuff = (b.enemy.atkBuff || 0) + face.v;
      battleLog('bt.logEnemyBuff', { num: faceNum, v: face.v }, 'bl-warn');
    }

    if (state.hero.hp <= 0) {
      loseBattle();
      renderBattle();
      return;
    }

    b.round += 1;
    rollBattleRound();
    renderBattle();
  }

  function winBattle() {
    const b = state.battle;
    b.phase = 'won';
    sfxGood();
    battleLog('bt.logWin', { name: b.enemy.name }, 'bl-good');
  }

  function loseBattle() {
    const b = state.battle;
    b.phase = 'lost';
    battleLog('bt.logLose', {}, 'bl-warn');
  }

  function closeBattleAndContinue() {
    const b = state.battle;
    if (!b || (b.phase !== 'won' && b.phase !== 'lost')) return;
    const won = b.phase === 'won';
    const onVictory = b.onVictory;
    const onDefeat = b.onDefeat;
    document.getElementById('battleOverlay').classList.add('hidden');
    state.battle = null;
    renderAll();
    if (won && onVictory) onVictory();
    if (!won && onDefeat) onDefeat();
  }

  // —— 战斗 UI 渲染 ——
  function battleEffectBadgeText(eff) {
    switch (eff.type) {
      case 'attack': return `${t('be.atk')}${eff.dmg + battleAtkBonus()}`;
      case 'hybrid': return `${t('be.atk')}${eff.dmg + battleAtkBonus()}+${t('be.def')}${eff.shield}`;
      case 'defend': return `${t('be.def')}${eff.shield}`;
      case 'heal': return `${t('be.heal')}${eff.heal}`;
      case 'reroll': return t('be.reroll');
      case 'flip': return t('be.flip');
      default: return '';
    }
  }

  function renderBattle() {
    const b = state.battle;
    if (!b) return;
    const overlay = document.getElementById('battleOverlay');
    if (overlay.classList.contains('hidden')) return;

    const enemyHpPct = Math.max(0, (b.enemy.hp / b.enemy.maxHp) * 100);
    const heroHpPct = Math.max(0, (state.hero.hp / state.hero.maxHp) * 100);
    const intent = getEnemyIntentFace();
    const intentNum = b.enemyFaceId + 1;
    const selEff = b.selected !== null ? getDieBattleEffect(b.dice[b.selected]) : null;
    const selectingAttack = selEff && (selEff.type === 'attack' || selEff.type === 'hybrid');
    const selectingIntervene = selEff && (selEff.type === 'reroll' || selEff.type === 'flip');

    // 敌方六面扫描面板
    const scanHtml = b.enemy.dieFaces
      .map((f, idx) => {
        const cur = idx === b.enemyFaceId;
        const opp = CUBE_SLOT_META[idx].oppId + 1;
        let txt;
        if (f.kind === 'atk') txt = t('bt.scanAtk', { v: f.v });
        else if (f.kind === 'def') txt = t('bt.scanDef', { v: f.v });
        else txt = t('bt.scanBuff', { v: f.v });
        return `<div class="scan-row ${cur ? 'scan-cur' : ''} ${f.kind === 'atk' && f.v >= 13 ? 'scan-big' : ''}">
          <span class="scan-num">${idx + 1}</span><span>${txt}</span><span class="scan-opp">↔${opp}</span>
        </div>`;
      })
      .join('');

    // 托盘骰子（方形立体骰面 + 回合投掷翻滚动效）
    const rolling = !!b.justRolled;
    b.justRolled = false;
    const trayHtml = b.dice
      .map((die, i) => {
        const eff = getDieBattleEffect(die);
        const tpl = FACE_TEMPLATES[eff.faceKey];
        const isSel = b.selected === i;
        const targetable = selectingIntervene && !die.used && !isSel;
        return `
        <div class="b-tray-die df-gloss type-${eff.type} ${die.used ? 'b-used' : ''} ${isSel ? 'b-selected' : ''} ${targetable ? 'b-targetable' : ''} ${rolling && !die.used ? 'die-rolling' : ''}"
             style="--die-i:${i}"
             data-tray-idx="${i}">
          ${pipHTML(die.faceId + 1)}
          <span class="b-die-num">${die.faceId + 1}</span>
          <span class="b-die-icon" style="color:${categoryColor(tpl.category)}">${getSvgIcon(tpl.icon, 20)}</span>
          <span class="b-die-eff">${battleEffectBadgeText(eff)}</span>
          <span class="b-die-src">${dieShort(state.diceBag[die.dieIdx])}</span>
        </div>`;
      })
      .join('');

    // 受击抖动标志（本次渲染生效后清除）
    const enemyHitCls = b.enemyHit ? 'hit-shake' : '';
    const heroHitCls = b.heroHit ? 'hit-shake' : '';
    b.enemyHit = false;
    b.heroHit = false;
    const intentSpinCls = b.intentSpin ? 'intent-spin' : '';
    b.intentSpin = false;
    const bigThreat = intent.kind === 'atk' && intent.v >= 13;

    const logHtml = b.log
      .slice(0, 3)
      .map((l) => `<div class="bl-line ${l.cls}">${t(l.key, l.params)}</div>`)
      .join('');

    let hintText;
    if (b.phase === 'won') hintText = t('bt.hintWon');
    else if (b.phase === 'lost') hintText = t('bt.hintLost');
    else if (selectingAttack) hintText = t('bt.hintAttack');
    else if (selectingIntervene) hintText = selEff.type === 'reroll' ? t('bt.hintReroll') : t('bt.hintFlip');
    else hintText = t('bt.hintIdle');

    overlay.innerHTML = `
      <div class="battle-stage-box">
        <div class="battle-topbar">
          <h2 class="battle-title">${t(b.kind === 'boss' ? 'bt.titleBoss' : 'bt.titleMob', { name: b.enemy.name })}</h2>
          <span class="badge badge-accent">${t('bt.round', { n: b.round })}</span>
        </div>

        <div class="battle-field">
          <div class="b-side b-hero-side ${heroHitCls}" id="bHeroPanel">
            <div class="b-figure b-hero-figure">D</div>
            <div class="b-name">${t('modal.duelHero')}</div>
            <div class="b-hpbar"><div class="b-hpfill" style="width:${heroHpPct}%"></div></div>
            <div class="b-hpnum">HP ${state.hero.hp} / ${state.hero.maxHp}</div>
            <div class="b-substats">
              <span class="b-shield-badge ${b.heroShield > 0 ? 'on' : ''}">${t('bt.shield')} ${b.heroShield}</span>
              <span class="b-stat-mini">ATK ${state.hero.atk}</span>
              <span class="b-stat-mini">DEF ${state.hero.def}</span>
            </div>
          </div>

          <div class="b-center-col">
            <div class="b-vs">VS</div>
            <div class="battle-log-strip">${logHtml}</div>
          </div>

          <div class="b-side b-enemy-side ${selectingAttack ? 'b-targetable-enemy' : ''} ${enemyHitCls}" id="bEnemyPanel">
            <div class="b-intent-wrap">
              <div class="b-intent-die intent-${intent.kind} ${selectingIntervene ? 'b-targetable' : ''} ${intentSpinCls} ${bigThreat ? 'intent-big-threat' : ''}" id="bIntentDie">
                ${pipHTML(intentNum, 'pipface-enemy')}
                <span class="b-die-num">${intentNum}</span>
                <span class="b-intent-txt">${intentFaceText(intent)}</span>
                <span class="b-intent-cap">${t('bt.intentCap')}</span>
              </div>
              <div class="b-scan-panel">${scanHtml}</div>
            </div>
            <div class="b-figure b-enemy-figure">${getSvgIcon(b.enemy.icon, 54)}</div>
            <div class="b-name">${b.enemy.name}</div>
            <div class="b-hpbar enemy"><div class="b-hpfill" style="width:${enemyHpPct}%"></div></div>
            <div class="b-hpnum">HP ${b.enemy.hp} / ${b.enemy.maxHp}</div>
            <div class="b-substats">
              <span class="b-shield-badge ${b.enemyShield > 0 ? 'on' : ''}">${t('bt.shield')} ${b.enemyShield}</span>
              ${b.enemy.atkBuff ? `<span class="b-stat-mini b-buff">ATK+${b.enemy.atkBuff}</span>` : ''}
            </div>
          </div>
        </div>

        <div class="battle-hint" id="battleHint">${hintText}</div>

        <div class="battle-tray-row">
          <div class="b-tray">${trayHtml}</div>
          ${
            b.phase === 'player'
              ? `<button class="btn btn-crimson b-endturn" id="btnEndTurn">${t('bt.endTurn')}</button>`
              : `<button class="btn btn-primary b-endturn" id="btnBattleContinue">${t(b.phase === 'won' ? 'bt.continueWin' : 'bt.continueLose')}</button>`
          }
        </div>
      </div>
    `;

    // 事件绑定
    overlay.querySelectorAll('[data-tray-idx]').forEach((el) => {
      el.onclick = () => handleTrayDieClick(Number(el.getAttribute('data-tray-idx')));
    });
    const enemyPanel = document.getElementById('bEnemyPanel');
    if (enemyPanel) {
      enemyPanel.onclick = (e) => {
        if (e.target.closest('#bIntentDie')) return;
        if (selectingAttack) executeAttackOnEnemy();
      };
    }
    const intentDie = document.getElementById('bIntentDie');
    if (intentDie) {
      intentDie.onclick = (e) => {
        e.stopPropagation();
        if (selectingIntervene) applyInterventionOnEnemyDie();
      };
    }
    const endBtn = document.getElementById('btnEndTurn');
    if (endBtn) endBtn.onclick = endPlayerTurn;
    const contBtn = document.getElementById('btnBattleContinue');
    if (contBtn) contBtn.onclick = closeBattleAndContinue;
  }

  // =========================================================================
  // 局外骰子改造工坊
  // =========================================================================
  function countDieContentFaces(faces) {
    return faces.filter((k) => k !== 'empty_road').length;
  }

  function countBagTotalCombatFaces(bag = state.diceBag) {
    let total = 0;
    for (const d of bag) {
      for (const k of d.faces) {
        if (FACE_TEMPLATES[k].category === 'combat') total += 1;
      }
    }
    return total;
  }

  function openDiceWorkshopModal() {
    const isPreview = state.workshopPreviewOnly;
    const curDie = state.diceBag[state.workshopDieIdx];
    const selSlot = state.workshopSelectedSlot;
    const selTpl = FACE_TEMPLATES[curDie.faces[selSlot]];
    const contentCount = countDieContentFaces(curDie.faces);
    const totalCombat = countBagTotalCombatFaces();

    const dieTabsHtml = state.diceBag
      .map((d, idx) => {
        const cNum = countDieContentFaces(d.faces);
        return `
          <div class="die-tab ${idx === state.workshopDieIdx ? 'active' : ''}" data-ws-die="${idx}">
            <div>${dieTitle(d)}</div>
            <div style="font-size:10px; opacity:0.8;">${t('die.contentCount', { c: cNum })}</div>
          </div>
        `;
      })
      .join('');

    const slotRowsHtml = curDie.faces
      .map((key, idx) => {
        const tpl = FACE_TEMPLATES[key];
        const meta = CUBE_SLOT_META[idx];
        const isSel = idx === selSlot;
        return `
          <div class="ws-slot-item ${isSel ? 'selected' : ''}" data-ws-slot="${idx}">
            <div style="display:flex; align-items:center; gap:8px;">
              <span style="color:${categoryColor(tpl.category)}; display:flex;">${getSvgIcon(tpl.icon, 18)}</span>
              <div>
                <div style="font-weight:700; font-size:12.5px;">${t('ws.faceNum', { num: meta.num })} ${tplName(tpl)}</div>
                <div style="font-size:11px; color:var(--text-muted);">${t('ws.stdDice', { pair: meta.pairText, cat: categoryLabel(tpl.category) })}</div>
              </div>
            </div>
            <div>
              ${
                !isSel
                  ? `<button class="btn btn-ghost btn-sm" data-swap-with="${idx}">${t('ws.swapWith', { num: selSlot + 1 })}</button>`
                  : `<span class="badge badge-gold">${t('ws.selected')}</span>`
              }
            </div>
          </div>
        `;
      })
      .join('');

    const runeRowsHtml = WORKSHOP_RUNE_KEYS.map((runeKey) => {
      const rune = FACE_TEMPLATES[runeKey];
      const isFreeEmpty = runeKey === 'empty_road';
      const cost = isFreeEmpty ? 0 : state.workshopFreeTokens > 0 ? 0 : rune.shopCost;
      const canAfford = state.hero.gold >= cost;

      const simBag = cloneDiceBag(state.diceBag);
      simBag[state.workshopDieIdx].faces[selSlot] = runeKey;
      const nextContent = countDieContentFaces(simBag[state.workshopDieIdx].faces);
      const nextTotalCombat = countBagTotalCombatFaces(simBag);

      const exceedsContentCap = nextContent > MAX_CONTENT_PER_DIE;
      const violatesCombatFloor = nextTotalCombat < MIN_TOTAL_COMBAT_FACES;
      const alreadySame = curDie.faces[selSlot] === runeKey;
      const disabled = !canAfford || exceedsContentCap || violatesCombatFloor || alreadySame;

      let btnLabel = isFreeEmpty
        ? t('ws.imprintEmpty')
        : state.workshopFreeTokens > 0
          ? t('ws.imprintFree')
          : t('ws.imprintCost', { cost });
      if (alreadySame) btnLabel = t('ws.imprintSame');
      else if (exceedsContentCap) btnLabel = t('ws.imprintCap');
      else if (violatesCombatFloor) btnLabel = t('ws.imprintFloor', { min: MIN_TOTAL_COMBAT_FACES });

      return `
        <div class="ws-rune-item">
          <div style="display:flex; align-items:center; gap:9px;">
            <span style="color:${categoryColor(rune.category)}; display:flex;">${getSvgIcon(rune.icon, 19)}</span>
            <div>
              <div style="font-weight:700; font-size:12.5px;">
                ${tplName(rune)}
                <span class="badge badge-muted" style="margin-left:4px;">${categoryLabel(rune.category)}</span>
              </div>
              <div style="font-size:11.5px; color:var(--text-dim);">${tplDesc(rune)}</div>
            </div>
          </div>
          <button class="btn btn-sm ${disabled ? 'btn-ghost' : 'btn-primary'}" data-imprint-rune="${runeKey}" ${disabled ? 'disabled' : ''}>
            ${btnLabel}
          </button>
        </div>
      `;
    }).join('');

    openModal(
      `
      <h2 class="modal-title">${t('ws.title')} ${isPreview ? t('ws.titlePreview') : t('ws.titleNext', { n: state.stageIdx + 2 })}</h2>
      <p class="modal-sub">${t('ws.sub', {
        gold: state.hero.gold,
        free: state.workshopFreeTokens > 0 ? t('ws.freeToken', { n: state.workshopFreeTokens }) : '',
        combat: totalCombat,
        min: MIN_TOTAL_COMBAT_FACES,
      })}</p>

      <div class="dice-bag-tabs" style="margin-bottom:12px;">${dieTabsHtml}</div>

      <div class="workshop-layout">
        <div>
          <h3 style="font-size:13px; margin-bottom:8px; color:var(--gold);">
            ${t('ws.col1', { die: dieTitle(curDie), c: contentCount, max: MAX_CONTENT_PER_DIE })}
          </h3>
          <div class="ws-face-grid">${slotRowsHtml}</div>
        </div>
        <div>
          <h3 style="font-size:13px; margin-bottom:8px; color:var(--gold);">
            ${t('ws.col2', { face: `${t('ws.faceNum', { num: selSlot + 1 })} ${tplName(selTpl)}` })}
          </h3>
          <div class="ws-shop-list">${runeRowsHtml}</div>
        </div>
      </div>

      <div class="modal-footer">
        ${
          isPreview
            ? `<button class="btn btn-primary" id="btnCloseWorkshopPreview">${t('ws.backBtn')}</button>`
            : `<button class="btn btn-emerald" id="btnProceedNextStage">${t('ws.nextBtn', { n: state.stageIdx + 2 })}</button>`
        }
      </div>
    `,
      [],
      () => openDiceWorkshopModal()
    );

    modalDialog.querySelectorAll('[data-ws-die]').forEach((tab) => {
      tab.onclick = () => {
        state.workshopDieIdx = Number(tab.getAttribute('data-ws-die'));
        state.workshopSelectedSlot = 0;
        openDiceWorkshopModal();
      };
    });

    modalDialog.querySelectorAll('[data-ws-slot]').forEach((el) => {
      el.onclick = (e) => {
        if (e.target.closest('[data-swap-with]')) return;
        state.workshopSelectedSlot = Number(el.getAttribute('data-ws-slot'));
        openDiceWorkshopModal();
      };
    });

    modalDialog.querySelectorAll('[data-swap-with]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const targetIdx = Number(btn.getAttribute('data-swap-with'));
        const a = state.workshopSelectedSlot;
        const arr = curDie.faces;
        const tmp = arr[a];
        arr[a] = arr[targetIdx];
        arr[targetIdx] = tmp;
        state.workshopSelectedSlot = targetIdx;
        sfxRotate();
        renderAll();
        openDiceWorkshopModal();
      };
    });

    modalDialog.querySelectorAll('[data-imprint-rune]').forEach((btn) => {
      btn.onclick = () => {
        const runeKey = btn.getAttribute('data-imprint-rune');
        const rune = FACE_TEMPLATES[runeKey];
        if (runeKey !== 'empty_road') {
          if (state.workshopFreeTokens > 0) {
            state.workshopFreeTokens -= 1;
          } else {
            if (state.hero.gold < rune.shopCost) return;
            state.hero.gold -= rune.shopCost;
          }
        }
        curDie.faces[state.workshopSelectedSlot] = runeKey;
        sfxGood();
        renderAll();
        openDiceWorkshopModal();
      };
    });

    const closeBtn = document.getElementById('btnCloseWorkshopPreview');
    if (closeBtn) {
      closeBtn.onclick = () => {
        closeModal();
        renderAll();
      };
    }
    const nextBtn = document.getElementById('btnProceedNextStage');
    if (nextBtn) {
      nextBtn.onclick = () => initStage(state.stageIdx + 1, false);
    }
  }

  function showHelpModal() {
    openModal(
      `
      <h2 class="modal-title">${t('help.title')}</h2>
      <div class="rules-article">
        <h3>${t('help.h1')}</h3>
        <ul>
          <li>${t('help.h1l1')}</li>
          <li>${t('help.h1l2')}</li>
          <li>${t('help.h1l3')}</li>
        </ul>
        <h3>${t('help.h2')}</h3>
        <ul>
          <li>${t('help.h2l1')}</li>
          <li>${t('help.h2l2')}</li>
          <li>${t('help.h2l3')}</li>
          <li>${t('help.h2l4')}</li>
        </ul>
        <h3>${t('help.h3')}</h3>
        <p>${t('help.h3p')}</p>
      </div>
      <div class="modal-footer">
        <button class="btn btn-primary" id="btnCloseHelp">${t('help.close')}</button>
      </div>
    `,
      [],
      () => showHelpModal()
    );
    document.getElementById('btnCloseHelp').onclick = () => closeModal();
  }

  // =========================================================================
  // 界面渲染
  // =========================================================================
  function inspectFaceOrCell(title, tagText, bodyHtml) {
    document.getElementById('inspectorTitle').textContent = title;
    document.getElementById('inspectorTag').textContent = tagText;
    document.getElementById('inspectorBody').innerHTML = bodyHtml;
  }

  function enemyIntentFacesHtml(dieFaces) {
    return dieFaces
      .map((f, idx) => {
        let txt;
        if (f.kind === 'atk') txt = t('bt.scanAtk', { v: f.v });
        else if (f.kind === 'def') txt = t('bt.scanDef', { v: f.v });
        else txt = t('bt.scanBuff', { v: f.v });
        const big = f.kind === 'atk' && f.v >= 13 ? ' style="color:#ff9aa5;font-weight:700;"' : '';
        return `<span${big}>[${idx + 1}]${txt}</span>`;
      })
      .join(' ');
  }

  function inspectTemplate(faceKey, contextNote = '') {
    const tpl = FACE_TEMPLATES[faceKey];
    if (!tpl) return;
    if (tpl.category === 'combat') {
      const prof = ENEMY_BATTLE_PROFILES[faceKey];
      const hp = Math.round(prof.baseHp * STAGES[state.stageIdx].enemyScale);
      const reward = scaleRewardForStage(tpl.reward, state.stageIdx);

      const lootParts = [];
      if (reward.atk) lootParts.push(t('ins.gainAtk', { v: reward.atk }));
      if (reward.def) lootParts.push(t('ins.gainDef', { v: reward.def }));
      if (reward.hp) lootParts.push(t('ins.gainHp', { v: reward.hp }));
      if (reward.gold) lootParts.push(t('ins.gainGold', { v: reward.gold }));

      inspectFaceOrCell(
        `${tplName(tpl)}${contextNote ? ` · ${contextNote}` : ''}`,
        t('ins.combatTag'),
        `
          <div class="ins-stat-line">
            <span>HP <b>${hp}</b></span>
          </div>
          <div>${t('ins.battleNote')}</div>
          <div class="ins-highlight" style="font-size:11px; line-height:1.5;">
            ${t('ins.intentTitle')}<br/>${enemyIntentFacesHtml(prof.dieFaces)}
          </div>
          <div class="ins-highlight">${t('ins.loot', {
            gains: lootParts.join(''),
            extra: tpl.triggersEvent ? t('ins.extraEvent') : '',
          })}</div>
        `
      );
    } else {
      inspectFaceOrCell(
        `${tplName(tpl)}${contextNote ? ` · ${contextNote}` : ''}`,
        categoryLabel(tpl.category),
        `<div>${tplDesc(tpl)}</div>`
      );
    }
  }

  function renderTopAndLeftPanels() {
    const st = STAGES[state.stageIdx];
    const leftCount = getUnusedDiceCount();
    document.getElementById('stageNameText').textContent = t('hud.stageFormat', {
      n: state.stageIdx + 1,
      total: STAGES.length,
      name: objName(st),
    });
    document.getElementById('diceLeftText').textContent = `${leftCount} / ${DICE_PER_STAGE}`;

    const pipsEl = document.getElementById('dicePips');
    pipsEl.innerHTML = '';
    for (let i = 0; i < DICE_PER_STAGE; i++) {
      const d = document.createElement('span');
      d.className = `dice-pip ${state.diceUsed[i] ? 'used' : ''}`;
      pipsEl.appendChild(d);
    }

    const minSteps = minStepsToBossNeighbor(state.playerPos.r, state.playerPos.c);
    document.getElementById('minStepsText').textContent =
      minSteps === 0 ? t('hud.minStepsArrived') : `${minSteps}`;

    document.getElementById('heroGoldBadge').textContent = `${state.hero.gold} ${t('panel.goldUnit')}`;
    document.getElementById('heroHpText').textContent = `${state.hero.hp} / ${state.hero.maxHp}`;
    const hpPct = Math.max(0, Math.min(100, (state.hero.hp / state.hero.maxHp) * 100));
    const hpBar = document.getElementById('heroHpBar');
    hpBar.style.width = `${hpPct}%`;
    hpBar.classList.toggle('low', hpPct <= 35);

    document.getElementById('heroAtkText').textContent = state.hero.atk;
    document.getElementById('heroDefText').textContent = state.hero.def;
    const avoided = countRemainingAvoidedCombats();
    document.getElementById('combatCountText').textContent = `${state.foughtCombats} / ${avoided}`;

    const boss = st.boss;
    const bossProf = BOSS_BATTLE_PROFILES[Math.min(state.stageIdx, BOSS_BATTLE_PROFILES.length - 1)];
    const atkVals = bossProf.dieFaces.filter((f) => f.kind === 'atk').map((f) => f.v);
    document.getElementById('bossTitleText').textContent = t('boss.cardTitle', { name: objName(boss) });
    document.getElementById('bossHpText').textContent = boss.hp;
    document.getElementById('bossAtkText').textContent = `${Math.min(...atkVals)} ~ ${Math.max(...atkVals)}`;

    const verdictBadge = document.getElementById('bossVerdictBadge');
    verdictBadge.className = 'badge badge-accent';
    verdictBadge.textContent = t('boss.duelType');
    document.getElementById('bossSimText').innerHTML =
      `<b>${t('boss.intentPreview')}</b>${enemyIntentFacesHtml(bossProf.dieFaces)}<br/><br/>${t('boss.simNote')}`;

    document.getElementById('logList').innerHTML = state.logs
      .slice(0, 14)
      .map((item) => `<li class="${item.type}">${t(item.key, item.params)}</li>`)
      .join('');
  }

  function renderPhaseControls() {
    document.querySelectorAll('.p-step').forEach((el) => {
      el.classList.toggle('active', el.getAttribute('data-step') === state.phase);
    });

    const descEl = document.getElementById('phaseDescText');
    const ctrlEl = document.getElementById('phaseControls');
    ctrlEl.innerHTML = '';

    if (state.phase === 'ROLL') {
      const die = getActiveDie();
      descEl.textContent = t('phase.rollDesc', { die: dieTitle(die) });
      const btn = document.createElement('button');
      btn.className = 'btn btn-primary';
      btn.textContent = t('phase.rollBtn', { die: dieShort(die) });
      btn.onclick = handleRollDie;
      ctrlEl.appendChild(btn);
    } else if (state.phase === 'PLACE') {
      const bNum = state.rolledBottomId + 1;
      const bTpl = getActiveFaceTpl(state.rolledBottomId);
      descEl.textContent = t('phase.placeDesc', { num: bNum, face: tplShort(bTpl) });

      const rotCCW = document.createElement('button');
      rotCCW.className = 'btn btn-sm';
      rotCCW.textContent = t('phase.rotCCW');
      rotCCW.onclick = () => rotatePlacedDie(-1);

      const rotCW = document.createElement('button');
      rotCW.className = 'btn btn-sm';
      rotCW.textContent = t('phase.rotCW');
      rotCW.onclick = () => rotatePlacedDie(1);

      ctrlEl.append(rotCCW, rotCW);
    } else if (state.phase === 'UNFOLD') {
      const count = state.unfolded.length;
      descEl.textContent = count < 6 ? t('phase.unfoldDesc', { count }) : t('phase.unfoldDone');

      const btnCCW = document.createElement('button');
      btnCCW.className = 'btn btn-sm';
      btnCCW.textContent = t('phase.rotCCW');
      btnCCW.onclick = () => rotatePlacedDie(-1);

      const btnCW = document.createElement('button');
      btnCW.className = 'btn btn-sm';
      btnCW.textContent = t('phase.rotCW');
      btnCW.onclick = () => rotatePlacedDie(1);

      const btnUndo = document.createElement('button');
      btnUndo.className = 'btn btn-ghost btn-sm';
      btnUndo.textContent = t('phase.undo');
      btnUndo.onclick = undoLastUnfoldStep;

      const btnReset = document.createElement('button');
      btnReset.className = 'btn btn-ghost btn-sm';
      btnReset.textContent = t('phase.reset');
      btnReset.disabled = count <= 1;
      btnReset.onclick = resetUnfoldToAnchor;

      const btnReanchor = document.createElement('button');
      btnReanchor.className = 'btn btn-ghost btn-sm';
      btnReanchor.textContent = t('phase.reanchor');
      btnReanchor.onclick = reselectAnchor;

      const btnConfirm = document.createElement('button');
      btnConfirm.className = 'btn btn-emerald';
      btnConfirm.textContent = t('phase.confirm');
      btnConfirm.disabled = count !== 6;
      btnConfirm.onclick = confirmUnfoldedRoad;

      ctrlEl.append(btnCCW, btnCW, btnUndo, btnReset, btnReanchor, btnConfirm);
    } else if (state.phase === 'MOVE') {
      const adjBoss = isAdjacentToBoss(state.playerPos.r, state.playerPos.c);
      const trappedNext = !adjBoss && !hasEmptyGridNeighbor(state.playerPos.r, state.playerPos.c);

      if (adjBoss) {
        descEl.textContent = t('phase.moveBoss');
      } else if (!state.hasMovedThisTurn) {
        descEl.textContent = t('phase.moveStart');
      } else if (trappedNext) {
        descEl.textContent = t('phase.moveTrapped');
      } else {
        descEl.textContent = t('phase.moveGo');
      }

      if (adjBoss) {
        const btnBoss = document.createElement('button');
        btnBoss.className = 'btn btn-crimson';
        btnBoss.textContent = t('phase.bossBtn');
        btnBoss.onclick = () => triggerBossBattle();
        ctrlEl.appendChild(btnBoss);
      } else {
        const btnEndMove = document.createElement('button');
        btnEndMove.className = 'btn btn-primary';
        btnEndMove.textContent = getUnusedDiceCount() > 0 ? t('phase.endMove') : t('phase.endMoveLast');
        btnEndMove.disabled =
          !state.hasMovedThisTurn || state.isWalking || (trappedNext && getReachableForwardPaths().size > 0);
        btnEndMove.onclick = endMovementTurn;
        ctrlEl.appendChild(btnEndMove);
      }
    }
  }

  // 为某骰子展开的格子绘制"组外轮廓"：仅在与同骰子格不相邻的边上画专属颜色内嵌描边
  function addDieFrameOutline(cellEl, dieIdx, r, c, unfoldedMap) {
    if (dieIdx === null || dieIdx === undefined) return;
    const color = DIE_FRAME_COLORS[dieIdx % DIE_FRAME_COLORS.length];
    const parts = [];
    for (const dir of DIR_ORDER) {
      const nr = r + DIRS[dir].dr;
      const nc = c + DIRS[dir].dc;
      let sameGroup = false;
      if (inBounds(nr, nc)) {
        const key = `${nr},${nc}`;
        if (unfoldedMap && unfoldedMap.has(key)) {
          sameGroup = true;
        } else {
          const nCell = state.board[nr][nc];
          sameGroup = nCell.kind === 'road' && nCell.dieIdx === dieIdx;
        }
      }
      if (!sameGroup) {
        if (dir === 'north') parts.push(`inset 0 3px 0 0 ${color}`);
        else if (dir === 'south') parts.push(`inset 0 -3px 0 0 ${color}`);
        else if (dir === 'west') parts.push(`inset 3px 0 0 0 ${color}`);
        else parts.push(`inset -3px 0 0 0 ${color}`);
      }
    }
    if (!parts.length) return;
    const frame = document.createElement('span');
    frame.className = 'die-frame';
    frame.style.boxShadow = parts.join(', ');
    cellEl.appendChild(frame);
  }

  function renderBoard() {
    const gridEl = document.getElementById('gridBoard');
    gridEl.innerHTML = '';

    const placeCandidates = state.phase === 'PLACE' ? getPlacementCandidates() : [];
    const placeMap = new Map(placeCandidates.map((p) => [`${p.r},${p.c}`, p]));

    const unfoldedMap = new Map();
    state.unfolded.forEach((u, idx) => unfoldedMap.set(`${u.r},${u.c}`, { ...u, idx }));

    // 翻面动效目标：仅当本回合新放入了面（长度增长）时，对最新面播放一次翻转动效
    let unfoldAnimTarget = null;
    if (state.unfolded.length > (state.unfoldAnimLen || 0) && state.unfolded.length > 0) {
      const lastU = state.unfolded[state.unfolded.length - 1];
      if (lastU.dirFromParent) {
        unfoldAnimTarget = { key: `${lastU.r},${lastU.c}`, dir: lastU.dirFromParent };
      }
    }
    state.unfoldAnimLen = state.unfolded.length;

    const ghostMap = getGhostUnfoldMap();
    const reachablePaths = getReachableForwardPaths();

    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const key = `${r},${c}`;
        const cell = state.board[r][c];
        const div = document.createElement('div');
        div.className = 'grid-cell';
        div.setAttribute('data-cell-key', key);

        // 1. 走廊连接桥
        for (const dir of DIR_ORDER) {
          if (cell.links[dir]) {
            const link = document.createElement('span');
            const isBossDoor =
              cell.kind === 'boss' ||
              (inBounds(r + DIRS[dir].dr, c + DIRS[dir].dc) &&
                state.board[r + DIRS[dir].dr][c + DIRS[dir].dc].kind === 'boss');
            link.className = `corridor-link dir-${dir} ${isBossDoor ? 'boss-link' : ''}`;
            div.appendChild(link);
          }
        }

        // 2. 格面基础内容
        if (cell.kind === 'empty' && !unfoldedMap.has(key) && !ghostMap.has(key) && !placeMap.has(key)) {
          div.innerHTML += `<span class="coord-tag">${r},${c}</span>`;
        }

        if (cell.kind === 'start') {
          div.classList.add('cell-start');
          div.innerHTML += `
            <div class="tile-icon-wrap" style="color:var(--cyan)">${getSvgIcon('start', 21)}</div>
            <span class="tile-short-label">${t('grid.start')}</span>
          `;
        } else if (cell.kind === 'boss') {
          div.classList.add('cell-boss');
          const boss = STAGES[state.stageIdx].boss;
          const bossProf = BOSS_BATTLE_PROFILES[Math.min(state.stageIdx, BOSS_BATTLE_PROFILES.length - 1)];
          div.innerHTML += `
            <span class="dmg-badge hp-badge">HP${boss.hp}</span>
            <div class="tile-icon-wrap" style="color:#ff6b7a">${getSvgIcon('boss', 22)}</div>
            <span class="tile-short-label">${t('grid.boss')}</span>
          `;
          div.onmouseenter = () => {
            inspectFaceOrCell(
              t('ins.bossTitle', { name: objName(boss) }),
              t('ins.bossTag'),
              `
                <div class="ins-stat-line">
                  <span>HP <b>${boss.hp}</b></span>
                </div>
                <div>${isJa() && boss.descJa ? boss.descJa : boss.desc}</div>
                <div class="ins-highlight" style="font-size:11px; line-height:1.5;">
                  ${t('ins.intentTitle')}<br/>${enemyIntentFacesHtml(bossProf.dieFaces)}
                </div>
              `
            );
          };
        } else if (cell.kind === 'road') {
          const tpl = FACE_TEMPLATES[cell.faceKey];
          div.classList.add('cell-road', `type-${tpl.category}`);
          if (cell.visited) div.classList.add('visited');

          if (cell.faceNum) {
            div.innerHTML += `<span class="face-num-chip">${cell.faceNum}</span>`;
          }

          if (tpl.category === 'empty_road') {
            div.innerHTML += `
              <span class="tile-short-label" style="color:${cell.visited ? 'var(--text-muted)' : '#8fa3c7'}; font-weight:500;">
                ${cell.visited ? '' : t('grid.empty')}
              </span>
            `;
          } else {
            if (!cell.visited && tpl.category === 'combat') {
              const ehp = Math.round(ENEMY_BATTLE_PROFILES[cell.faceKey].baseHp * STAGES[state.stageIdx].enemyScale);
              div.innerHTML += `<span class="dmg-badge hp-badge">HP${ehp}</span>`;
            }
            div.innerHTML += `
              <div class="tile-icon-wrap" style="color:${categoryColor(tpl.category)}">${getSvgIcon(tpl.icon, 20)}</div>
              <span class="tile-short-label">${cell.visited ? t('grid.settled') : tplShort(tpl)}</span>
            `;
          }
          div.onmouseenter = () =>
            inspectTemplate(
              cell.faceKey,
              t('ins.roadCtx', {
                num: cell.faceNum,
                state: cell.visited ? t('ins.roadVisited') : t('ins.roadUnvisited'),
              })
            );
          addDieFrameOutline(div, cell.dieIdx, r, c, null);
        }

        // 3. 放置底面候选格
        if (placeMap.has(key)) {
          const cand = placeMap.get(key);
          const bKey = getActiveFaceKey(state.rolledBottomId);
          const bNum = state.rolledBottomId + 1;
          if (cand.valid) {
            div.classList.add('place-candidate');
            div.innerHTML += `
              <span class="face-num-chip">${bNum}</span>
              <span class="tile-short-label" style="color:var(--gold)">${t('grid.placeHint', { num: bNum })}</span>
            `;
            div.onclick = () => placeAnchorAt(r, c);
            div.onmouseenter = () => inspectTemplate(bKey, t('ins.placeCtx', { num: bNum }));
            addDieFrameOutline(div, state.activeDieIdx, r, c, null);
          } else {
            div.classList.add('place-blocked');
            div.innerHTML += `<span class="tile-short-label" style="color:#ff7a7a">${t('grid.blocked')}</span>`;
          }
        }

        // 4. 正在展开的骰面与幽灵候选格
        if (unfoldedMap.has(key)) {
          const u = unfoldedMap.get(key);
          const fKey = getActiveFaceKey(u.faceId);
          const tpl = FACE_TEMPLATES[fKey];
          const fNum = u.faceId + 1;
          const isCursor = u.idx === state.unfoldCursorIdx;
          const leaf = isUnfoldedLeaf(u.idx);

          div.classList.add('unfolding-placed', `type-${tpl.category}`);
          if (u.idx === 0) div.classList.add('is-anchor');
          if (isCursor) div.classList.add('unfold-cursor-active');
          if (leaf) div.classList.add('can-undo-leaf');
          if (unfoldAnimTarget && unfoldAnimTarget.key === key) {
            div.classList.add(`flip-in-${unfoldAnimTarget.dir}`);
          }

          // 预览所有正交相邻连通桥
          for (const dir of DIR_ORDER) {
            const nr = r + DIRS[dir].dr;
            const nc = c + DIRS[dir].dc;
            if (!inBounds(nr, nc)) continue;
            const nKey = `${nr},${nc}`;
            if (unfoldedMap.has(nKey) || isPassableKind(state.board[nr][nc].kind)) {
              const isBossAdj = state.board[nr][nc].kind === 'boss';
              div.innerHTML += `<span class="corridor-link ${isBossAdj ? 'boss-link' : 'preview-link'} dir-${dir}"></span>`;
            }
          }

          div.innerHTML += `<span class="face-num-chip">${fNum}</span>`;

          if (tpl.category === 'combat') {
            const ehp = Math.round(ENEMY_BATTLE_PROFILES[fKey].baseHp * STAGES[state.stageIdx].enemyScale);
            div.innerHTML += `<span class="dmg-badge hp-badge">HP${ehp}</span>`;
          }

          if (tpl.category === 'empty_road') {
            div.innerHTML += `<span class="tile-short-label" style="color:#b8c8e6">${t('grid.empty')}</span>`;
          } else {
            div.innerHTML += `
              <div class="tile-icon-wrap" style="color:${categoryColor(tpl.category)}">${getSvgIcon(tpl.icon, 20)}</div>
              <span class="tile-short-label">${tplShort(tpl)}</span>
            `;
          }

          if (u.idx === 0) {
            div.innerHTML += `<span class="anchor-tag">${t('grid.anchor')}</span>`;
          }

          div.onmouseenter = () =>
            inspectTemplate(
              fKey,
              isCursor ? t('ins.cursorCtx', { num: fNum }) : t('ins.leafCtx', { num: fNum })
            );

          addDieFrameOutline(div, state.activeDieIdx, r, c, unfoldedMap);

          div.onclick = () => {
            if (state.unfoldCursorIdx !== u.idx) {
              state.unfoldCursorIdx = u.idx;
              sfxRotate();
              renderAll();
            } else if (leaf) {
              removeUnfoldedLeaf(u.idx);
            }
          };
        } else if (ghostMap.has(key)) {
          const g = ghostMap.get(key);
          const fKey = getActiveFaceKey(g.faceId);
          const tpl = FACE_TEMPLATES[fKey];
          const fNum = g.faceId + 1;
          div.classList.add('unfold-ghost');
          if (!g.completable) div.classList.add('dead-branch-ghost');

          div.innerHTML += `<span class="face-num-chip">${fNum}</span>`;

          if (tpl.category === 'combat') {
            const ehp = Math.round(ENEMY_BATTLE_PROFILES[fKey].baseHp * STAGES[state.stageIdx].enemyScale);
            div.innerHTML += `<span class="dmg-badge hp-badge">HP${ehp}</span>`;
          }

          if (tpl.category === 'empty_road') {
            div.innerHTML += `<span class="tile-short-label" style="color:#9ad8f5">${t('grid.empty')}</span>`;
          } else {
            div.innerHTML += `
              <div class="tile-icon-wrap" style="color:${categoryColor(tpl.category)}; opacity:0.88">${getSvgIcon(tpl.icon, 18)}</div>
              <span class="tile-short-label" style="color:#bdeaff">${tplShort(tpl)}</span>
            `;
          }

          div.onmouseenter = () =>
            inspectTemplate(
              fKey,
              g.completable ? t('ins.ghostCtx', { num: fNum }) : t('ins.ghostDead', { num: fNum })
            );

          if (g.completable) {
            div.onclick = () => {
              state.unfolded.push({
                faceId: g.faceId,
                r: g.r,
                c: g.c,
                orientation: g.orientation,
                parentIndex: g.parentIndex,
                dirFromParent: g.dirFromParent,
              });
              state.unfoldCursorIdx = state.unfolded.length - 1;
              sfxFold();
              renderAll();
            };
          }
        }

        // 5. 移动阶段可达格（悬停高亮行进路线）
        if (reachablePaths.has(key)) {
          div.classList.add(cell.kind === 'boss' ? 'move-boss-ready' : 'move-reachable');
          const hoverPath = reachablePaths.get(key);
          div.addEventListener('mouseenter', () => {
            gridEl.querySelectorAll('.move-path-hover').forEach((el) => el.classList.remove('move-path-hover'));
            hoverPath.forEach((step) => {
              const stepEl = gridEl.querySelector(`[data-cell-key="${step.r},${step.c}"]`);
              if (stepEl) stepEl.classList.add('move-path-hover');
            });
          });
          div.addEventListener('mouseleave', () => {
            gridEl.querySelectorAll('.move-path-hover').forEach((el) => el.classList.remove('move-path-hover'));
          });
          div.onclick = () => handleMoveTargetClick(r, c);
        }

        // 6. 勇者棋子
        if (state.playerPos.r === r && state.playerPos.c === c) {
          const token = document.createElement('div');
          token.className = 'hero-token';
          token.textContent = 'D';
          div.appendChild(token);
        }

        gridEl.appendChild(div);
      }
    }
  }

  function renderRightCubeAndCrossShowcase() {
    const activeDie = getActiveDie();
    document.getElementById('activeDieTitle').textContent = t('die.titleFormat', { die: dieTitle(activeDie) });

    // 1. 骰子切换栏
    const tabsEl = document.getElementById('diceBagTabs');
    tabsEl.innerHTML = '';
    state.diceBag.forEach((d, idx) => {
      const tab = document.createElement('div');
      tab.className = `die-tab ${idx === state.activeDieIdx ? 'active' : ''} ${state.diceUsed[idx] && state.phase === 'ROLL' ? 'used' : ''}`;
      tab.innerHTML = `<i class="die-dot" style="background:${DIE_FRAME_COLORS[idx % DIE_FRAME_COLORS.length]}"></i>${dieShort(d)}`;
      tab.title =
        state.phase === 'ROLL' && !state.diceUsed[idx]
          ? t('die.switchTip', { die: dieTitle(d) })
          : dieTitle(d);
      if (state.phase === 'ROLL' && !state.diceUsed[idx]) {
        tab.onclick = () => {
          state.activeDieIdx = idx;
          sfxRotate();
          renderAll();
        };
      }
      tabsEl.appendChild(tab);
    });

    // 2. 十字展开图朝向
    const isPreRollView = state.phase === 'ROLL' || state.rolledBottomId === null;
    const ori = isPreRollView
      ? getBaseOrientationForBottom(0)
      : state.unfolded.length > 0
        ? state.unfolded[0].orientation
        : getCurrentAnchorOrientation();

    const badge = document.getElementById('rolledBottomBadge');
    const crossModeLabel = document.getElementById('crossModeLabel');
    const progressEl = document.getElementById('unfoldProgressText');

    if (isPreRollView) {
      badge.textContent = t('die.preRollBadge');
      badge.className = 'badge badge-accent';
      crossModeLabel.textContent = t('die.crossPreLabel');
      const contentFaces = countDieContentFaces(activeDie.faces);
      progressEl.textContent = t('die.progressPre', { c: contentFaces, e: 6 - contentFaces });
    } else {
      const bNum = state.rolledBottomId + 1;
      const bf = getActiveFaceTpl(state.rolledBottomId);
      badge.textContent = t('die.bottomBadge', { num: bNum, face: tplShort(bf) });
      badge.className = 'badge badge-gold';
      crossModeLabel.textContent = t('die.crossCurLabel');
      progressEl.textContent =
        state.phase === 'UNFOLD'
          ? t('die.progressUnfold', { n: state.unfolded.length })
          : t('die.progressDone');
    }

    const unfoldedIds = new Set(state.unfolded.map((u) => u.faceId));
    const crossLayout = [
      null,
      { slot: 'north', posHint: isPreRollView ? '' : t('c.north').slice(0, 1) },
      null,
      { slot: 'west', posHint: isPreRollView ? '' : t('c.west').slice(0, 1) },
      { slot: 'down', posHint: isPreRollView ? '' : t('grid.anchor') },
      { slot: 'east', posHint: isPreRollView ? '' : t('c.east').slice(0, 1) },
      null,
      { slot: 'south', posHint: isPreRollView ? '' : t('c.south').slice(0, 1) },
      null,
      null,
      { slot: 'up', posHint: isPreRollView ? '' : t('slot.up').slice(0, 1) },
      null,
    ];

    const crossGrid = document.getElementById('miniCrossGrid');
    crossGrid.innerHTML = '';
    crossLayout.forEach((item) => {
      const card = document.createElement('div');
      if (!item) {
        card.className = 'cross-face-card empty-pad';
        crossGrid.appendChild(card);
        return;
      }
      const fId = ori[item.slot];
      const fNum = fId + 1;
      const fKey = activeDie.faces[fId];
      const tpl = FACE_TEMPLATES[fKey];
      const isEmptyRoad = tpl.category === 'empty_road';
      const isCenter = item.slot === 'down' && !isPreRollView;
      const isPlaced = unfoldedIds.has(fId);

      card.className = [
        'cross-face-card',
        isEmptyRoad ? 'is-empty-face' : '',
        isCenter ? 'slot-center-bottom' : '',
        isPlaced ? 'slot-unfolded' : '',
      ].join(' ');

      // 共通ダイス：展示该面在战斗中的效果（攻击/护盾/回复/重掷/翻面）
      const btEff = FACE_BATTLE_EFFECTS[fKey];
      const btColorMap = { attack: '#ff9d7a', hybrid: '#ff9d7a', defend: '#7ed4ff', heal: '#6fe3a5', reroll: '#ffd166', flip: '#d1a6ff' };
      const btColor = btColorMap[btEff.type] || '#9aa8c2';

      card.innerHTML = `
        ${pipHTML(fNum)}
        <span class="cf-num-badge">${fNum}</span>
        <span class="cf-pos-hint" style="color:${btColor};font-weight:700;">${battleEffectBadgeText(btEff)}</span>
        ${
          isEmptyRoad
            ? `<span class="cf-title" style="color:#6e82a8; font-weight:500; margin-top:6px;">${t('grid.empty')}</span>`
            : `
              <span style="color:${categoryColor(tpl.category)}; display:flex; margin-top:4px;">${getSvgIcon(tpl.icon, 18)}</span>
              <span class="cf-title" style="color:${categoryColor(tpl.category)}">${tplShort(tpl)}</span>
            `
        }
      `;
      card.onmouseenter = () =>
        inspectTemplate(fKey, t('ins.crossCtx', { die: dieTitle(activeDie), num: fNum, opp: 7 - fNum }));
      crossGrid.appendChild(card);
    });

    // 3. 3D 辅助立体骰子
    const cubeEl = document.getElementById('cube3d');
    cubeEl.querySelectorAll('.cube-face').forEach((faceEl) => {
      const slot = faceEl.getAttribute('data-cube-slot');
      const faceId = ori[slot];
      const fNum = faceId + 1;
      const tpl = FACE_TEMPLATES[activeDie.faces[faceId]];
      faceEl.classList.toggle('is-bottom-slot', slot === 'down' && !isPreRollView);
      faceEl.innerHTML = `
        ${pipHTML(fNum)}
        <span class="cf-dir">[${fNum}]</span>
        <span style="color:${categoryColor(tpl.category)}; display:flex;">${getSvgIcon(tpl.icon, 18)}</span>
        <span class="cf-name" style="color:${tpl.category === 'empty_road' ? '#7b8fb5' : 'var(--text-main)'}">${tplShort(tpl)}</span>
      `;
    });

    // 4. 键位速查 + 反全规避实时统计
    let remainingNonCombat = 0;
    state.diceBag.forEach((d, idx) => {
      const includeThis =
        !state.diceUsed[idx] ||
        (idx === state.activeDieIdx && (state.phase === 'PLACE' || state.phase === 'UNFOLD'));
      if (includeThis) {
        remainingNonCombat += d.faces.filter((k) => FACE_TEMPLATES[k].category !== 'combat').length;
      }
    });
    const distNeeded = minStepsToBossNeighbor(state.playerPos.r, state.playerPos.c);

    document.getElementById('guardMetrics').innerHTML = `
      <div class="kbd-hint-box">
        <div><span class="kbd-chip">Space</span> ${t('guard.kbd1')}</div>
        <div><span class="kbd-chip">↑ ↓ ← →</span> ${t('guard.kbd2')}</div>
        <div><span class="kbd-chip">Q</span> <span class="kbd-chip">E</span> ${t('guard.kbd3')} &nbsp;·&nbsp; <span class="kbd-chip">Z</span> ${t('guard.kbd4')}</div>
      </div>
      <div class="guard-stat-row">
        <span>${t('guard.statMax')}</span>
        <b style="color:${remainingNonCombat < distNeeded ? 'var(--amber)' : 'var(--emerald)'}">${remainingNonCombat} ${t('guard.unit')}</b>
      </div>
      <div class="guard-stat-row">
        <span>${t('guard.statNeed')}</span>
        <b>${distNeeded} ${t('guard.unit')}</b>
      </div>
      <p style="font-size:11.5px; line-height:1.38;">
        ${t('guard.note', { n: 24 - countBagTotalCombatFaces() })}
      </p>
    `;
  }

  function renderAll() {
    renderTopAndLeftPanels();
    renderPhaseControls();
    renderBoard();
    renderRightCubeAndCrossShowcase();
  }

  // =========================================================================
  // 语言切换
  // =========================================================================
  function toggleLanguage() {
    const next = window.I18N.lang === 'ja' ? 'zh' : 'ja';
    window.I18N.setLang(next);
    if (state.modalReopen) {
      state.modalReopen();
    } else {
      closeModal();
    }
    renderAll();
  }

  // =========================================================================
  // 键盘与顶部按钮
  // =========================================================================
  document.getElementById('btnLang').onclick = toggleLanguage;
  document.getElementById('btnHelp').onclick = showHelpModal;
  document.getElementById('btnPreviewWorkshop').onclick = () => {
    state.workshopPreviewOnly = true;
    state.workshopDieIdx = state.activeDieIdx;
    state.workshopSelectedSlot = 0;
    openDiceWorkshopModal();
  };
  document.getElementById('btnRestartStage').onclick = () => initStage(state.stageIdx, true);
  document.getElementById('btnNewRun').onclick = () => startNewRun();

  document.getElementById('gridBoard').addEventListener('contextmenu', (e) => {
    if (state.phase === 'UNFOLD') {
      e.preventDefault();
      undoLastUnfoldStep();
    }
  });

  function mapKeyToDir(e) {
    switch (e.key) {
      case 'ArrowUp':
      case 'w':
      case 'W':
        return 'north';
      case 'ArrowDown':
      case 's':
      case 'S':
        return 'south';
      case 'ArrowLeft':
      case 'a':
      case 'A':
        return 'west';
      case 'ArrowRight':
      case 'd':
      case 'D':
        return 'east';
      default:
        return null;
    }
  }

  window.addEventListener('keydown', (e) => {
    // 战斗覆盖层激活期间：键盘由战斗系统接管
    if (state.battle) {
      if (['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        handleTrayDieClick(Number(e.key) - 1);
      } else if (e.key === 'Escape') {
        state.battle.selected = null;
        renderBattle();
      } else if (e.code === 'Space' || e.key === 'Enter') {
        e.preventDefault();
        if (state.battle.phase === 'player') endPlayerTurn();
        else closeBattleAndContinue();
      }
      return;
    }

    if (!modalBackdrop.classList.contains('hidden')) {
      if (['1', '2', '3'].includes(e.key)) {
        const idx = Number(e.key) - 1;
        const fn = state.activeModalChoices[idx];
        if (typeof fn === 'function') {
          e.preventDefault();
          fn();
        }
      }
      return;
    }

    const dir = mapKeyToDir(e);
    if (dir) {
      e.preventDefault();
      if (state.phase === 'PLACE') {
        placeAnchorByDir(dir);
      } else if (state.phase === 'UNFOLD') {
        handleArrowUnfold(dir);
      } else if (state.phase === 'MOVE') {
        handleArrowMove(dir);
      }
      return;
    }

    const key = e.key.toLowerCase();
    if (key === 'q') {
      rotatePlacedDie(-1);
    } else if (key === 'e') {
      rotatePlacedDie(1);
    } else if (key === 'z' || e.key === 'Backspace') {
      if (state.phase === 'UNFOLD') {
        e.preventDefault();
        undoLastUnfoldStep();
      }
    } else if (e.code === 'Space') {
      e.preventDefault();
      if (state.phase === 'ROLL') {
        handleRollDie();
      } else if (state.phase === 'UNFOLD' && state.unfolded.length === 6) {
        confirmUnfoldedRoad();
      } else if (state.phase === 'MOVE') {
        if (isAdjacentToBoss(state.playerPos.r, state.playerPos.c)) {
          triggerBossBattle();
        } else if (state.hasMovedThisTurn) {
          endMovementTurn();
        }
      }
    }
  });

  // 启动：应用静态 i18n 标签 + 新开局
  window.I18N.applyStatic();
  startNewRun();

  // 调试辅助：?autotest=1 自动铺出两颗骰子的道路（用于无头截图验证描边/连通）
  const autotestMode = new URLSearchParams(location.search).get('autotest');
  if (autotestMode) {
    setTimeout(() => {
      const unfoldUntilDone = (dirs) => {
        for (const d of dirs) {
          if (state.unfolded.length >= 6) break;
          handleArrowUnfold(d);
        }
      };
      handleRollDie();
      placeAnchorByDir('south');
      unfoldUntilDone(['east','east','north','west','south','east','south','south','south','west','west','north','east','north']);
      if (state.unfolded.length === 6) confirmUnfoldedRoad();
      handleArrowMove('south');
      if (state.hasMovedThisTurn) endMovementTurn();
      handleRollDie();
      placeAnchorByDir('south');
      unfoldUntilDone(['south','south','south','south','south','east','east','north','west','west']);
      if (state.unfolded.length === 6) confirmUnfoldedRoad();

      // ?autotest=battle：直接触发一场战斗并自动操作（验证战斗引擎与UI全流程）
      if (autotestMode === 'battle') {
        setTimeout(() => {
          startBattle({ kind: 'mob', faceKey: 'combat_berserk', onVictory: () => {}, onDefeat: () => {} });
          const autoTimer = setInterval(() => {
            const b = state.battle;
            if (!b) { clearInterval(autoTimer); return; }
            if (b.phase !== 'player') return;
            const intent = b.enemy.dieFaces[b.enemyFaceId];
            const unused = b.dice
              .map((d, i) => ({ d, i, eff: getDieBattleEffect(d) }))
              .filter((x) => !x.d.used);
            // 大招威胁：优先用翻面/重掷干预敌骰
            if (intent.kind === 'atk' && intent.v >= 13) {
              const tool = unused.find((x) => x.eff.type === 'flip') || unused.find((x) => x.eff.type === 'reroll');
              if (tool) { b.selected = tool.i; applyInterventionOnEnemyDie(); return; }
            }
            const atk = unused.find((x) => x.eff.type === 'attack' || x.eff.type === 'hybrid');
            if (atk) { b.selected = atk.i; executeAttackOnEnemy(); return; }
            const self = unused.find((x) => x.eff.type === 'defend' || x.eff.type === 'heal');
            if (self) { executeSelfEffect(self.i); return; }
            endPlayerTurn();
          }, 240);
        }, 500);
      }
    }, 300);
  }
})();
