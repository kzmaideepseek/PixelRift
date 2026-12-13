/* ============================================================
   art.js — 实图资源加载（WebP，合计约 88KB）
   图片只做氛围层：地面纹理烘焙进竞技场缓存，主视觉用于菜单背景。
   纯程序化像素画仍是主体，图片缺失时全部自动退回原有效果。
   ============================================================ */
(function (PR) {
  "use strict";

  var imgs = {};
  var loading = false;

  var A = {
    PATHS: {
      floor: "src/assets/arena_floor.webp",
      title: "src/assets/title_art.webp"
    },

    load: function () {
      if (loading || typeof Image !== "function") return;
      loading = true;
      for (var k in this.PATHS) {
        (function (key, src) {
          var im = new Image();
          im.onload = function () {
            /* 地面纹理晚于 Arena.init 到达：重烘焙一次缓存 */
            if (key === "floor" && PR.Arena && PR.Arena.build) {
              PR.Arena.build(PR.Arena.theme || "stone");
            }
          };
          im.onerror = function () { imgs[key] = null; };
          im.src = src;
          imgs[key] = im;
        })(k, this.PATHS[k]);
      }
    },

    /* 未加载完成返回 null，调用方必须自己兜底 */
    get: function (key) {
      var im = imgs[key];
      return (im && im.complete && im.naturalWidth > 0) ? im : null;
    }
  };

  PR.Art = A;

})(window.PR);
