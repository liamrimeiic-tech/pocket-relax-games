/**
 * 高压洗砖去苔 —— 20 幅庭院青苔与复古花砖关卡定义
 * 采用 UMD 包装，兼容浏览器全局变量 window.TileCleanLevels 与 Node require()
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TileCleanLevels = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /**
   * 20 个关卡定义（ID 严格为 tile-01 ~ tile-20）
   * 字段说明：
   * - id / index: 关卡唯一标识与序号
   * - name / subtitle / region: 简体中文标题、意境短句与庭院风物标签
   * - pattern: 程序化 Canvas 花砖绘制纹样键名
   * - tileCols / tileRows: 画面砖格行列数（也用于驱动砖缝黑垢与青苔分布）
   * - gridSize: 逻辑污垢网格分辨率（正方形 gridSize × gridSize）
   * - highlightThreshold / completeThreshold: 残斑高亮与自动收尾净度阈值
   * - palette: 釉面基础色、主纹色、副纹色、点缀色、砖缝色、湿润压暗色
   * - dirt: 浮尘(dust)、厚苔(moss)、砖缝黑垢(grime) 密度与确定性随机种子
   */
  const levels = [
    {
      id: 'tile-01',
      index: 1,
      name: '江南青石阶',
      subtitle: '雨后巷口老青石，先以水幕扫净浮泥',
      region: '江南小院',
      pattern: 'bluestone',
      tileCols: 3,
      tileRows: 3,
      gridSize: 48,
      highlightThreshold: 0.88,
      completeThreshold: 0.96,
      palette: {
        base: '#cfd4cf',
        primary: '#97a49f',
        secondary: '#b8c1bc',
        accent: '#6f7e78',
        grout: '#6d6f67',
        wetTint: 'rgba(26, 48, 44, 0.24)'
      },
      dirt: {
        dustBase: 0.72,
        dustVar: 0.22,
        mossBase: 0.28,
        mossVar: 0.28,
        grimeBase: 0.14,
        grimeGroutBoost: 0.42,
        mossClusters: 4,
        grimePatches: 2,
        seed: 101
      }
    },
    {
      id: 'tile-02',
      index: 2,
      name: '葡式蓝白花砖',
      subtitle: '钴蓝海浪绽白釉，日影落在廊柱边',
      region: '海滨白墙',
      pattern: 'azulejo',
      tileCols: 3,
      tileRows: 3,
      gridSize: 48,
      highlightThreshold: 0.88,
      completeThreshold: 0.96,
      palette: {
        base: '#f6f3ea',
        primary: '#2458a6',
        secondary: '#5286d0',
        accent: '#183a75',
        grout: '#9b9589',
        wetTint: 'rgba(18, 48, 92, 0.22)'
      },
      dirt: {
        dustBase: 0.68,
        dustVar: 0.24,
        mossBase: 0.34,
        mossVar: 0.30,
        grimeBase: 0.16,
        grimeGroutBoost: 0.48,
        mossClusters: 5,
        grimePatches: 3,
        seed: 202
      }
    },
    {
      id: 'tile-03',
      index: 3,
      name: '南洋娘惹花砖',
      subtitle: '孔雀翠羽嵌珊瑚，骑楼旧阶生青苔',
      region: '南洋骑楼',
      pattern: 'peranakan',
      tileCols: 3,
      tileRows: 3,
      gridSize: 48,
      highlightThreshold: 0.88,
      completeThreshold: 0.96,
      palette: {
        base: '#f9f2e1',
        primary: '#1c8c7e',
        secondary: '#df6b60',
        accent: '#e4b343',
        grout: '#8f8474',
        wetTint: 'rgba(18, 66, 60, 0.22)'
      },
      dirt: {
        dustBase: 0.70,
        dustVar: 0.25,
        mossBase: 0.40,
        mossVar: 0.30,
        grimeBase: 0.18,
        grimeGroutBoost: 0.50,
        mossClusters: 6,
        grimePatches: 3,
        seed: 303
      }
    },
    {
      id: 'tile-04',
      index: 4,
      name: '摩洛哥几何砖',
      subtitle: '八角星纹交织处，最易积存深色尘垢',
      region: '中庭泉池',
      pattern: 'moroccan',
      tileCols: 3,
      tileRows: 3,
      gridSize: 48,
      highlightThreshold: 0.88,
      completeThreshold: 0.96,
      palette: {
        base: '#efe5cf',
        primary: '#1e5078',
        secondary: '#cf7435',
        accent: '#28867a',
        grout: '#7b6f5e',
        wetTint: 'rgba(20, 44, 64, 0.24)'
      },
      dirt: {
        dustBase: 0.72,
        dustVar: 0.22,
        mossBase: 0.42,
        mossVar: 0.32,
        grimeBase: 0.22,
        grimeGroutBoost: 0.54,
        mossClusters: 6,
        grimePatches: 4,
        seed: 404
      }
    },
    {
      id: 'tile-05',
      index: 5,
      name: '樱庭石板路',
      subtitle: '暮春落樱沾湿泥，冲洗过后满地温润',
      region: '樱花庭院',
      pattern: 'sakura',
      tileCols: 4,
      tileRows: 4,
      gridSize: 48,
      highlightThreshold: 0.88,
      completeThreshold: 0.96,
      palette: {
        base: '#ece7e0',
        primary: '#df91a1',
        secondary: '#b8b0a6',
        accent: '#f6cdd5',
        grout: '#7b756f',
        wetTint: 'rgba(64, 46, 54, 0.20)'
      },
      dirt: {
        dustBase: 0.66,
        dustVar: 0.26,
        mossBase: 0.38,
        mossVar: 0.32,
        grimeBase: 0.16,
        grimeGroutBoost: 0.46,
        mossClusters: 6,
        grimePatches: 3,
        seed: 505
      }
    },
    {
      id: 'tile-06',
      index: 6,
      name: '水波马赛克',
      subtitle: '晴蓝鱼鳞叠微波，冲去池垢现清泉',
      region: '浅池露台',
      pattern: 'fishscale',
      tileCols: 4,
      tileRows: 4,
      gridSize: 48,
      highlightThreshold: 0.88,
      completeThreshold: 0.96,
      palette: {
        base: '#d6eef4',
        primary: '#2f9ab5',
        secondary: '#76c7d8',
        accent: '#196d88',
        grout: '#8aa0a5',
        wetTint: 'rgba(14, 62, 80, 0.24)'
      },
      dirt: {
        dustBase: 0.64,
        dustVar: 0.26,
        mossBase: 0.48,
        mossVar: 0.30,
        grimeBase: 0.20,
        grimeGroutBoost: 0.52,
        mossClusters: 7,
        grimePatches: 4,
        seed: 606
      }
    },
    {
      id: 'tile-07',
      index: 7,
      name: '徽州青砖雕',
      subtitle: '粉墙黛瓦回纹砖，旋喷直击缝里黑垢',
      region: '古宅天井',
      pattern: 'huizhou',
      tileCols: 3,
      tileRows: 3,
      gridSize: 48,
      highlightThreshold: 0.88,
      completeThreshold: 0.96,
      palette: {
        base: '#d7d5ce',
        primary: '#5a6266',
        secondary: '#878f90',
        accent: '#3b4245',
        grout: '#595954',
        wetTint: 'rgba(26, 34, 38, 0.26)'
      },
      dirt: {
        dustBase: 0.74,
        dustVar: 0.20,
        mossBase: 0.46,
        mossVar: 0.32,
        grimeBase: 0.26,
        grimeGroutBoost: 0.58,
        mossClusters: 7,
        grimePatches: 5,
        seed: 707
      }
    },
    {
      id: 'tile-08',
      index: 8,
      name: '托斯卡纳陶砖',
      subtitle: '赤陶六角暖阳色，泥斑褪尽似烤面包',
      region: '阳光庄园',
      pattern: 'terracotta',
      tileCols: 4,
      tileRows: 4,
      gridSize: 48,
      highlightThreshold: 0.88,
      completeThreshold: 0.96,
      palette: {
        base: '#df9d73',
        primary: '#b9643d',
        secondary: '#cf8056',
        accent: '#e8c49e',
        grout: '#806955',
        wetTint: 'rgba(72, 34, 18, 0.24)'
      },
      dirt: {
        dustBase: 0.76,
        dustVar: 0.20,
        mossBase: 0.40,
        mossVar: 0.32,
        grimeBase: 0.22,
        grimeGroutBoost: 0.52,
        mossClusters: 6,
        grimePatches: 4,
        seed: 808
      }
    },
    {
      id: 'tile-09',
      index: 9,
      name: '京都竹影苔阶',
      subtitle: '幽竹廊下青苔厚，慢扫碎苔听水声',
      region: '岚山竹径',
      pattern: 'bamboo',
      tileCols: 4,
      tileRows: 4,
      gridSize: 48,
      highlightThreshold: 0.88,
      completeThreshold: 0.96,
      palette: {
        base: '#e3e7dc',
        primary: '#7a9670',
        secondary: '#b4c2a7',
        accent: '#4a6445',
        grout: '#646b5d',
        wetTint: 'rgba(26, 48, 28, 0.26)'
      },
      dirt: {
        dustBase: 0.62,
        dustVar: 0.24,
        mossBase: 0.58,
        mossVar: 0.30,
        grimeBase: 0.24,
        grimeGroutBoost: 0.56,
        mossClusters: 8,
        grimePatches: 4,
        seed: 909
      }
    },
    {
      id: 'tile-10',
      index: 10,
      name: '西西里柠檬砖',
      subtitle: '明黄柠果伴蓝叶，洗亮整个仲夏午后',
      region: '海崖果园',
      pattern: 'lemon',
      tileCols: 3,
      tileRows: 3,
      gridSize: 48,
      highlightThreshold: 0.88,
      completeThreshold: 0.96,
      palette: {
        base: '#faf4e2',
        primary: '#e8b923',
        secondary: '#2560a8',
        accent: '#3e8c4c',
        grout: '#958b76',
        wetTint: 'rgba(28, 52, 74, 0.20)'
      },
      dirt: {
        dustBase: 0.72,
        dustVar: 0.24,
        mossBase: 0.44,
        mossVar: 0.32,
        grimeBase: 0.20,
        grimeGroutBoost: 0.54,
        mossClusters: 6,
        grimePatches: 4,
        seed: 1010
      }
    },
    {
      id: 'tile-11',
      index: 11,
      name: '雨后鹅卵小径',
      subtitle: '溪石拼就圆润纹，石缝苔痕需细冲',
      region: '溪畔茶寮',
      pattern: 'pebble',
      tileCols: 4,
      tileRows: 4,
      gridSize: 48,
      highlightThreshold: 0.88,
      completeThreshold: 0.96,
      palette: {
        base: '#d4ccc0',
        primary: '#8f887d',
        secondary: '#b4a895',
        accent: '#637673',
        grout: '#6d665c',
        wetTint: 'rgba(34, 38, 36, 0.26)'
      },
      dirt: {
        dustBase: 0.74,
        dustVar: 0.20,
        mossBase: 0.52,
        mossVar: 0.30,
        grimeBase: 0.26,
        grimeGroutBoost: 0.58,
        mossClusters: 7,
        grimePatches: 5,
        seed: 1111
      }
    },
    {
      id: 'tile-12',
      index: 12,
      name: '敦煌藻井纹',
      subtitle: '朱砂石青描金莲，尘封沙土焕光华',
      region: '丝路画廊',
      pattern: 'dunhuang',
      tileCols: 3,
      tileRows: 3,
      gridSize: 48,
      highlightThreshold: 0.88,
      completeThreshold: 0.96,
      palette: {
        base: '#f1dfc2',
        primary: '#b64a38',
        secondary: '#2f6d7e',
        accent: '#c9973b',
        grout: '#7b634b',
        wetTint: 'rgba(54, 34, 24, 0.24)'
      },
      dirt: {
        dustBase: 0.82,
        dustVar: 0.16,
        mossBase: 0.36,
        mossVar: 0.28,
        grimeBase: 0.26,
        grimeGroutBoost: 0.56,
        mossClusters: 6,
        grimePatches: 5,
        seed: 1212
      }
    },
    {
      id: 'tile-13',
      index: 13,
      name: '波斯琉璃星',
      subtitle: '孔雀琉璃嵌金线，日光底下生碧辉',
      region: '琉璃拱廊',
      pattern: 'persian',
      tileCols: 4,
      tileRows: 4,
      gridSize: 48,
      highlightThreshold: 0.88,
      completeThreshold: 0.96,
      palette: {
        base: '#e4f0ec',
        primary: '#0f7c78',
        secondary: '#1d4f8c',
        accent: '#d6a543',
        grout: '#7c8580',
        wetTint: 'rgba(12, 48, 56, 0.24)'
      },
      dirt: {
        dustBase: 0.70,
        dustVar: 0.22,
        mossBase: 0.50,
        mossVar: 0.32,
        grimeBase: 0.28,
        grimeGroutBoost: 0.60,
        mossClusters: 7,
        grimePatches: 5,
        seed: 1313
      }
    },
    {
      id: 'tile-14',
      index: 14,
      name: '海盐方格釉',
      subtitle: '奶白雾蓝水磨石，颗粒彩点愈冲愈亮',
      region: '海风露台',
      pattern: 'terrazzo',
      tileCols: 4,
      tileRows: 4,
      gridSize: 48,
      highlightThreshold: 0.88,
      completeThreshold: 0.96,
      palette: {
        base: '#f2f0e8',
        primary: '#5d8ca8',
        secondary: '#d18e6b',
        accent: '#7aa696',
        grout: '#969792',
        wetTint: 'rgba(32, 52, 62, 0.20)'
      },
      dirt: {
        dustBase: 0.74,
        dustVar: 0.22,
        mossBase: 0.44,
        mossVar: 0.32,
        grimeBase: 0.24,
        grimeGroutBoost: 0.56,
        mossClusters: 7,
        grimePatches: 5,
        seed: 1414
      }
    },
    {
      id: 'tile-15',
      index: 15,
      name: '古刹铜钱阶',
      subtitle: '方孔铜纹印青苔，古朴石面重见天日',
      region: '山寺回廊',
      pattern: 'coin',
      tileCols: 4,
      tileRows: 4,
      gridSize: 48,
      highlightThreshold: 0.88,
      completeThreshold: 0.96,
      palette: {
        base: '#c9ccc2',
        primary: '#527366',
        secondary: '#87765c',
        accent: '#394c44',
        grout: '#575a52',
        wetTint: 'rgba(22, 38, 32, 0.28)'
      },
      dirt: {
        dustBase: 0.72,
        dustVar: 0.20,
        mossBase: 0.60,
        mossVar: 0.28,
        grimeBase: 0.30,
        grimeGroutBoost: 0.62,
        mossClusters: 8,
        grimePatches: 6,
        seed: 1515
      }
    },
    {
      id: 'tile-16',
      index: 16,
      name: '法式黑白棋盘',
      subtitle: '象牙八角嵌炭菱，洗出明朗对比秩序',
      region: '洋房门廊',
      pattern: 'checker',
      tileCols: 4,
      tileRows: 4,
      gridSize: 48,
      highlightThreshold: 0.88,
      completeThreshold: 0.96,
      palette: {
        base: '#f1ece1',
        primary: '#353a3e',
        secondary: '#6e7275',
        accent: '#c5a467',
        grout: '#7b7870',
        wetTint: 'rgba(24, 28, 32, 0.24)'
      },
      dirt: {
        dustBase: 0.76,
        dustVar: 0.20,
        mossBase: 0.48,
        mossVar: 0.32,
        grimeBase: 0.30,
        grimeGroutBoost: 0.64,
        mossClusters: 7,
        grimePatches: 6,
        seed: 1616
      }
    },
    {
      id: 'tile-17',
      index: 17,
      name: '山泉荷叶砖',
      subtitle: '碧水叠波红鲤跃，拂开厚苔池水清',
      region: '荷塘曲桥',
      pattern: 'lotus',
      tileCols: 3,
      tileRows: 3,
      gridSize: 48,
      highlightThreshold: 0.88,
      completeThreshold: 0.96,
      palette: {
        base: '#d9ede7',
        primary: '#3d8f78',
        secondary: '#e16a56',
        accent: '#f0b8c0',
        grout: '#6d7e76',
        wetTint: 'rgba(18, 58, 50, 0.25)'
      },
      dirt: {
        dustBase: 0.66,
        dustVar: 0.24,
        mossBase: 0.62,
        mossVar: 0.28,
        grimeBase: 0.28,
        grimeGroutBoost: 0.60,
        mossClusters: 9,
        grimePatches: 5,
        seed: 1717
      }
    },
    {
      id: 'tile-18',
      index: 18,
      name: '金缮冰裂釉',
      subtitle: '天青瓷面金线游，细润水幕映清辉',
      region: '宋瓷茶庭',
      pattern: 'celadon',
      tileCols: 4,
      tileRows: 4,
      gridSize: 48,
      highlightThreshold: 0.88,
      completeThreshold: 0.96,
      palette: {
        base: '#cbe0db',
        primary: '#7ca79f',
        secondary: '#d4ab55',
        accent: '#4d736b',
        grout: '#6c7c77',
        wetTint: 'rgba(22, 54, 52, 0.23)'
      },
      dirt: {
        dustBase: 0.72,
        dustVar: 0.22,
        mossBase: 0.56,
        mossVar: 0.30,
        grimeBase: 0.32,
        grimeGroutBoost: 0.64,
        mossClusters: 8,
        grimePatches: 6,
        seed: 1818
      }
    },
    {
      id: 'tile-19',
      index: 19,
      name: '巴塞罗那彩花',
      subtitle: '暖橘翠绿弧线花，阳光倾洒旧街角',
      region: '花街广场',
      pattern: 'barcelona',
      tileCols: 4,
      tileRows: 4,
      gridSize: 48,
      highlightThreshold: 0.88,
      completeThreshold: 0.96,
      palette: {
        base: '#f6eddb',
        primary: '#d9693d',
        secondary: '#2f8a6e',
        accent: '#e0b23c',
        grout: '#807668',
        wetTint: 'rgba(56, 38, 28, 0.22)'
      },
      dirt: {
        dustBase: 0.76,
        dustVar: 0.20,
        mossBase: 0.58,
        mossVar: 0.28,
        grimeBase: 0.32,
        grimeGroutBoost: 0.66,
        mossClusters: 8,
        grimePatches: 6,
        seed: 1919
      }
    },
    {
      id: 'tile-20',
      index: 20,
      name: '御苑九宫龙纹砖',
      subtitle: '霁蓝描金祥云涌，压轴大洗耀满园',
      region: '御苑主台',
      pattern: 'imperial',
      tileCols: 3,
      tileRows: 3,
      gridSize: 48,
      highlightThreshold: 0.88,
      completeThreshold: 0.96,
      palette: {
        base: '#f3e8d0',
        primary: '#1f4478',
        secondary: '#cf9e3d',
        accent: '#a93a32',
        grout: '#6d6254',
        wetTint: 'rgba(18, 34, 62, 0.25)'
      },
      dirt: {
        dustBase: 0.80,
        dustVar: 0.18,
        mossBase: 0.60,
        mossVar: 0.28,
        grimeBase: 0.36,
        grimeGroutBoost: 0.68,
        mossClusters: 9,
        grimePatches: 7,
        seed: 2020
      }
    }
  ];

  return { levels };
});
