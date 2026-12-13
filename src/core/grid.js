/* ============================================================
   grid.js — 空间哈希网格（Spatial Hash Grid）
   把 960×540 世界切成 64px 格子，每帧把敌人按中心点入格。
   查询时只遍历覆盖格子，O(n²) 全表扫描 → O(n + k)。
   网格只做粗筛候选，精确距离判定留给调用方。
   ============================================================ */
(function (PR) {
  "use strict";

  var CELL = 64;

  /**
   * @param {Array} list    敌人数组引用（rebuild 时读当前内容）
   * @param {number} worldW 世界宽（默认 960）
   * @param {number} worldH 世界高（默认 540）
   */
  function Grid(list, worldW, worldH) {
    this.list = list;
    this.cell = CELL;
    this.cols = Math.max(1, Math.ceil((worldW || 960) / CELL));
    this.rows = Math.max(1, Math.ceil((worldH || 540) / CELL));
    this.buckets = new Array(this.cols * this.rows);
    for (var i = 0; i < this.buckets.length; i++) this.buckets[i] = [];
    this.rebuild();
  }

  /* 每帧调一次：清空格子，把 !dead 的敌人按中心点入格 */
  Grid.prototype.rebuild = function () {
    var b = this.buckets;
    for (var i = 0; i < b.length; i++) b[i].length = 0;
    var list = this.list;
    var cols = this.cols, rows = this.rows, cell = this.cell;
    for (var j = 0; j < list.length; j++) {
      var e = list[j];
      if (e.dead) continue;
      var cx = (e.x / cell) | 0;
      var cy = (e.y / cell) | 0;
      if (cx < 0) cx = 0; else if (cx >= cols) cx = cols - 1;
      if (cy < 0) cy = 0; else if (cy >= rows) cy = rows - 1;
      b[cy * cols + cx].push(e);
    }
  };

  /**
   * 返回中心落在 [x-r,x+r]×[y-r,y+r] 覆盖格内的候选数组（超集语义）。
   * 精确距离判定由调用方做。
   * @param {number} x  查询中心 X
   * @param {number} y  查询中心 Y
   * @param {number} r  查询半径（覆盖格子的矩形半径）
   * @param {Array}  [out] 可选复用数组（会先清空）
   * @returns {Array} 候选敌人数组
   */
  Grid.prototype.query = function (x, y, r, out) {
    if (!out) out = [];
    else out.length = 0;
    var cell = this.cell;
    var cx0 = ((x - r) / cell) | 0;
    var cy0 = ((y - r) / cell) | 0;
    var cx1 = ((x + r) / cell) | 0;
    var cy1 = ((y + r) / cell) | 0;
    var cols = this.cols, rows = this.rows;
    if (cx0 < 0) cx0 = 0;
    if (cy0 < 0) cy0 = 0;
    if (cx1 >= cols) cx1 = cols - 1;
    if (cy1 >= rows) cy1 = rows - 1;
    var b = this.buckets;
    for (var cy = cy0; cy <= cy1; cy++) {
      var rowOff = cy * cols;
      for (var cx = cx0; cx <= cx1; cx++) {
        var bucket = b[rowOff + cx];
        for (var i = 0; i < bucket.length; i++) {
          out.push(bucket[i]);
        }
      }
    }
    return out;
  };

  PR.Grid = Grid;
})(window.PR);
