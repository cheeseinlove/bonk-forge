(function (global) {
  'use strict';
  const BF = (global.BonkForge = global.BonkForge || {});

  BF.RARITY_META = {
    common: { label: '精良', weight: 46 },
    rare: { label: '稀有', weight: 32 },
    epic: { label: '史诗', weight: 16 },
    legendary: { label: '传说', weight: 6 },
  };

  BF.RELIC_CATALOG = [
    {
      id: 'thunder_anvil',
      name: '雷神之砧',
      icon: '🌩',
      rarity: 'rare',
      tags: ['连锁', '雷电'],
      desc: '每连续击中 4 次，自动召雷横扫该洞口所在一整行，对沿途所有地鼠造成连锁电击！',
    },
    {
      id: 'echo_mallet',
      name: '双生回响',
      icon: '🪃',
      rarity: 'epic',
      tags: ['快敲', '破甲'],
      desc: '每次左键快敲有 38% 概率在 0.14 秒后产生一次「残影回响」追加敲击（直接破甲或双倍打击 Boss）！',
    },
    {
      id: 'seismic_core',
      name: '余震熔核',
      icon: '💥',
      rarity: 'epic',
      tags: ['重锤', '范围'],
      desc: '右键重锤从「十字范围」升级为「完整 3×3 全场震荡」，且命中 2 只及以上地鼠时返还 1 格能量！',
    },
    {
      id: 'midas_greed',
      name: '黄金贪婪',
      icon: '👑',
      rarity: 'rare',
      tags: ['经济', '成长'],
      desc: '黄金财宝鼠刷新率翻倍；每持有 40 矿金，你的所有敲击积分永久 +12%！',
    },
    {
      id: 'spiked_gauntlet',
      name: '棘刺铁护手',
      icon: '🧤',
      rarity: 'common',
      tags: ['防御', '弹反'],
      desc: '左键直接快敲「尖刺毒棘鼠」不再受伤断连，反而会将其强行弹飞并获得 +220 赏金！',
    },
    {
      id: 'overclock_coil',
      name: '过载狂热线圈',
      icon: '🔥',
      rarity: 'legendary',
      tags: ['狂热', '全自动'],
      desc: '共振狂热持续时间 +3 秒；狂热期间每 0.32 秒自动降下一道天雷狂轰随机现身地鼠！',
    },
    {
      id: 'brass_metronome',
      name: '黄铜节拍器',
      icon: '⏱',
      rarity: 'common',
      tags: ['暴击', '节拍'],
      desc: '精准暴击(SNAP)判定窗口放宽 65%，且每次精准暴击额外回复 +0.4 秒波次时间！',
    },
    {
      id: 'tesla_conduit',
      name: '磁暴十字增幅',
      icon: '⚡',
      rarity: 'rare',
      tags: ['连锁', '雷电'],
      desc: '磁暴电鼠释放「横 + 竖」完整十字雷网，且所有雷电连锁伤害与积分 +90%！',
    },
    {
      id: 'chain_powder',
      name: '链式火药桶',
      icon: '🧨',
      rarity: 'rare',
      tags: ['连锁', '爆破'],
      desc: '爆裂矿鼠爆炸积分 +80%，且爆炸波及到的其他地鼠被击败时会追加一次微型余爆！',
    },
    {
      id: 'pocket_chrono',
      name: '时空怀表芯',
      icon: '⌛',
      rarity: 'epic',
      tags: ['时间', '暴击'],
      desc: '时计鼠额外恢复 +2.5 秒；子弹时间慢动作期间，你的所有敲击强制视为精准暴击！',
    },
    {
      id: 'momentum_engine',
      name: '动量狂潮引擎',
      icon: '🌀',
      rarity: 'legendary',
      tags: ['连击', '范围'],
      desc: '连击达到 12 以上时，每一次普通快敲都会向周围相邻洞口迸发冲击波！',
    },
    {
      id: 'loaded_dice',
      name: '灌铅幸运骰',
      icon: '🎲',
      rarity: 'epic',
      tags: ['暴击', '经济'],
      desc: '任意敲击有 18% 概率触发「大满贯暴击」：本次得分 ×4 并直接喷出 12 枚矿金！',
    },
    {
      id: 'siphon_forge',
      name: '虹吸锻炉芯',
      icon: '🔋',
      rarity: 'common',
      tags: ['重锤', '续航'],
      desc: '重锤最大能量上限 +1（最高 6 格），且每敲中 6 只地鼠立刻充满 1 格重锤能量！',
    },
    {
      id: 'combo_shield',
      name: '熔铜连击护符',
      icon: '🛡',
      rarity: 'common',
      tags: ['防御', '连击'],
      desc: '每波额外获得 +2 层「连击护盾」：敲空或触雷时消耗护盾保住连击与倍率！',
    },
    {
      id: 'ember_harvest',
      name: '余烬狂热炉',
      icon: '☄',
      rarity: 'common',
      tags: ['连锁', '狂热'],
      desc: '通过雷电、爆炸、重锤波或棱镜间接击败地鼠时，狂热充能翻倍且每只多掉 +4 矿金！',
    },
    {
      id: 'anvil_overdrive',
      name: '巨匠超载之锤',
      icon: '⚒',
      rarity: 'legendary',
      tags: ['全能', '终极'],
      desc: '所有敲击与连锁最终得分 ×1.45；每次进入共振狂热时立刻充满全部重锤能量！',
    },
  ];

  BF.getRelicDef = function (id) {
    return BF.RELIC_CATALOG.find((r) => r.id === id) || null;
  };

  BF.rollRelicDraft = function (ownedIds, waveNum, count = 3) {
    const ownedSet = new Set(ownedIds);
    const pool = BF.RELIC_CATALOG.filter((r) => !ownedSet.has(r.id));
    if (pool.length <= count) return pool.slice();

    // Slightly boost epic/legendary odds on later waves
    const waveBoost = Math.min(2.2, 1 + (waveNum - 1) * 0.25);
    const chosen = [];
    const remaining = pool.slice();

    while (chosen.length < count && remaining.length > 0) {
      let total = 0;
      const weights = remaining.map((r) => {
        let w = BF.RARITY_META[r.rarity].weight;
        if (r.rarity === 'epic') w *= waveBoost;
        if (r.rarity === 'legendary') w *= waveBoost * 1.15;
        total += w;
        return w;
      });
      let roll = Math.random() * total;
      let pickIdx = 0;
      for (let i = 0; i < weights.length; i++) {
        roll -= weights[i];
        if (roll <= 0) {
          pickIdx = i;
          break;
        }
      }
      chosen.push(remaining.splice(pickIdx, 1)[0]);
    }
    return chosen;
  };
})(window);
