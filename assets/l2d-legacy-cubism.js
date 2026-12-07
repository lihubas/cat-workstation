/* =========================================================================
 * Live2D Web 渲染引擎（纳西妲等 Cubism 3/4 模型）
 * - Core 加载器：https://cdn.jsdelivr.net/npm/live2dcubismcore/live2dcubismcore.min.js
 *   （随 index.html 以 <script> 引入，暴露全局 window.Live2DCubismCore）
 * - Framework：通过 esm.sh 云端编译 TypeScript 源码，import() 动态加载
 * - 模型：本地 assets/l2d/<模型目录>/（含 *.model3.json + .moc3 + 贴图 + 动作）
 * 移植自 Live2D 官方 CubismWebSamples 的 LAppModel 流程。
 * 任意异常都会向上抛出，由上层回退到精灵图桌宠，保证工作台不崩。
 * ========================================================================= */
(function () {
  'use strict';

  var FRAMEWORK_URL = 'https://esm.sh/gh/Live2D/CubismWebFramework@develop/src/live2dcubismframework.ts';
  var SHADER_PATH = 'https://cdn.jsdelivr.net/gh/Live2D/CubismWebFramework@develop/Shaders/WebGL/';

  // 动作优先级（与官方 LAppDefine 一致）
  var PriorityNone = 0, PriorityIdle = 1, PriorityNormal = 2, PriorityForce = 3;

  function assert(cond, msg) { if (!cond) throw new Error(msg || 'Live2D assert'); }

  // 加载 PNG 贴图为 WebGL 纹理
  function loadGlTexture(gl, url, premultiply) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = function () {
        try {
          var tex = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply ? 1 : 0);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
          gl.generateMipmap(gl.TEXTURE_2D);
          resolve(tex);
        } catch (e) { reject(e); }
      };
      img.onerror = function () { reject(new Error('贴图加载失败: ' + url)); };
      img.src = url;
    });
  }

  function fetchBuf(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error('文件读取失败(' + r.status + '): ' + url);
      return r.arrayBuffer();
    });
  }

  // 极简 subdelegate（替代官方 LAppSubdelegate，只提供画布/gl/帧缓冲）
  function makeSubdelegate(canvas, gl) {
    return {
      getCanvas: function () { return canvas; },
      getGlManager: function () { return { getGl: function () { return gl; } }; },
      getTextureManager: function () { return null; },
      getFrameBuffer: function () { return null; }
    };
  }

  // 模型类：在官方 CubismUserModel 基础上只覆盖 setupTextures（自行加载纹理）
  function L2DModel(C) {
    function Model() {
      // 直接调用 CubismUserModel 构造（ESM 下为 C.CubismUserModel）
      C.CubismUserModel.call(this);
      this._ready = false;
      this._gl = null;
      this._homeDir = '';
      this._modelSetting = null;
      this._motions = this._motions || new Map();
      this._eyeBlinkIds = [];
      this._lipSyncIds = [];
      this._eyeBlink = null;
      this._breath = null;
      this._sleeping = false;
      this._lastT = 0;
    }
    Model.prototype = Object.create(C.CubismUserModel.prototype);
    Model.prototype.constructor = Model;

    Model.prototype.setupTextures = function () {
      var self = this;
      var usePremultiply = true;
      var n = this._modelSetting.getTextureCount();
      var pending = [];
      for (var i = 0; i < n; i++) {
        var name = this._modelSetting.getTextureFileName(i);
        if (!name) continue;
        pending.push(
          loadGlTexture(self._gl, self._homeDir + name, usePremultiply)
            .then(function (tex) { self.getRenderer().bindTexture(i, tex); })
        );
      }
      this.getRenderer().setIsPremultipliedAlpha(usePremultiply);
      return Promise.all(pending);
    };

    // 完整加载：moc3 + 物理 + 动作 + 眨眼/呼吸 + 布局 + 渲染器/贴图/着色器
    Model.prototype.loadAll = function (dir, model3Name) {
      var self = this;
      this._homeDir = dir;
      var gl = this._gl;
      return fetchBuf(dir + model3Name).then(function (buf) {
        self._modelSetting = new C.CubismModelSettingJson(buf, buf.byteLength);
        return fetchBuf(dir + self._modelSetting.getModelFileName());
      }).then(function (mocBuf) {
        self.loadModel(mocBuf, false); // 创建 model + renderer + motionManager
        var chain = Promise.resolve();
        if (self._modelSetting.getPhysicsFileName()) {
          chain = chain.then(function () {
            return fetchBuf(dir + self._modelSetting.getPhysicsFileName());
          }).then(function (pbuf) { self.loadPhysics(pbuf, pbuf.byteLength); });
        }
        return chain;
      }).then(function () {
        // 预加载所有动作组
        var groups = [];
        for (var g = 0; g < self._modelSetting.getMotionGroupCount(); g++) {
          groups.push(self._modelSetting.getMotionGroupName(g));
        }
        // 记录待机动作组：优先 'Idle'，否则用第一个可用组（模型没有 Idle 时也能动起来）
        self._idleGroup = groups.indexOf('Idle') >= 0 ? 'Idle' : (groups[0] || 'Idle');
        return groups.reduce(function (seq, group) {
          var cnt = self._modelSetting.getMotionCount(group);
          return seq.then(function () {
            var inner = Promise.resolve();
            for (var i = 0; i < cnt; i++) {
              inner = inner.then(function () {
                return fetchBuf(dir + self._modelSetting.getMotionFileName(group, i));
              }).then(function (mbuf) {
                // autoDelete=false：动作可反复播放（摸头/喂零食多次点击不崩）
                var m = self.loadMotion(mbuf, mbuf.byteLength, group + '_' + i,
                  null, null, false);
                if (m) {
                  m.setEffectIds(self._eyeBlinkIds, self._lipSyncIds);
                  self._motions.set(group + '_' + i, m);
                }
              });
            }
            return inner;
          });
        }, Promise.resolve());
      }).then(function () {
        // 眨眼/口型参数 ID
        self._eyeBlinkIds = [];
        for (var e = 0; e < self._modelSetting.getEyeBlinkParameterCount(); e++) {
          self._eyeBlinkIds.push(self._modelSetting.getEyeBlinkParameterId(e));
        }
        self._lipSyncIds = [];
        for (var l = 0; l < self._modelSetting.getLipSyncParameterCount(); l++) {
          self._lipSyncIds.push(self._modelSetting.getLipSyncParameterId(l));
        }
        if (self._eyeBlinkIds.length) self._eyeBlink = C.CubismEyeBlink.create(self._modelSetting);
        // 呼吸
        self._breath = C.CubismBreath.create();
        var bid = C.CubismFramework.getIdManager().getId(C.CubismDefaultParameterId.ParamBreath);
        self._breath.setParameters([
          new C.BreathParameterData(self._idParamAngleX || C.CubismFramework.getIdManager().getId(C.CubismDefaultParameterId.ParamAngleX), 0, 15, 6.5345, 0.5),
          new C.BreathParameterData(self._idParamAngleY || C.CubismFramework.getIdManager().getId(C.CubismDefaultParameterId.ParamAngleY), 0, 8, 3.5345, 0.5),
          new C.BreathParameterData(bid, 0.5, 0.5, 3.2345, 1)
        ]);
        // 布局（把模型摆到视图中心）
        var layout = new Map();
        self._modelSetting.getLayoutMap(layout);
        self.getModelMatrix().setupFromLayout(layout);
        // 渲染器 + 贴图 + 着色器
        self.createRenderer(gl.canvas.width, gl.canvas.height);
        return self.setupTextures().then(function () {
          self.getRenderer().startUp(gl);
          self.getRenderer().loadShaders(SHADER_PATH);
          self._ready = true;
        });
      });
    };

    // 每帧更新（移植 LAppModel.update，去掉官方 UpdateScheduler，直接驱动效果）
    Model.prototype.tick = function (nowMs) {
      if (!this._ready) return;
      var delta = this._lastT ? (nowMs - this._lastT) / 1000 : 0.016;
      this._lastT = nowMs;
      if (delta > 0.1) delta = 0.1; // 防卡顿后跳变

      this.getModel().loadParameters();
      if (this._sleeping) {
        // 就寝：不播放动作，_motionUpdated 置否
        this._motionUpdated = false;
      } else if (this.getMotionManager().isFinished()) {
        if (this._modelSetting.getMotionCount(this._idleGroup) > 0) {
          this.startRandomMotion(this._idleGroup, PriorityIdle);
        }
      } else {
        this._motionUpdated = this.getMotionManager().updateMotion(this.getModel(), delta);
      }
      this.getModel().saveParameters();

      if (this.getPhysics()) this.getPhysics().evaluate(this.getModel(), delta);
      if (this._eyeBlink) this._eyeBlink.update(this.getModel(), delta);
      if (this._breath) this._breath.update(this.getModel(), delta);

      this.getModel().update();
    };

    Model.prototype.draw = function (gl) {
      if (!this._ready || !this.getModel()) return;
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      var proj = new C.CubismMatrix44();
      proj.multiplyByMatrix(this.getModelMatrix());
      this.getRenderer().setRenderState(null, [0, 0, gl.canvas.width, gl.canvas.height]);
      this.getRenderer().setMvpMatrix(proj);
      this.getRenderer().drawModel(SHADER_PATH);
    };

    Model.prototype.startRandomMotion = function (group, priority) {
      if (this._modelSetting.getMotionCount(group) === 0) return;
      var no = Math.floor(Math.random() * this._modelSetting.getMotionCount(group));
      return this.startMotion(group, no, priority);
    };

    Model.prototype.startMotion = function (group, no, priority) {
      var motion = this._motions.get(group + '_' + no);
      if (!motion) return;
      if (priority !== PriorityForce) {
        if (!this.getMotionManager().reserveMotion(priority)) return;
      } else {
        this.getMotionManager().setReservePriority(priority);
      }
      return this.getMotionManager().startMotionPriority(motion, false, priority);
    };

    Model.prototype.hit = function (area, x, y) {
      if (this._opacity < 1 || !this._modelSetting) return false;
      for (var i = 0; i < this._modelSetting.getHitAreasCount(); i++) {
        if (this._modelSetting.getHitAreaName(i) === area) {
          return this.isHit(this._modelSetting.getHitAreaId(i), x, y);
        }
      }
      return false;
    };

    Model.prototype.setSleep = function (v) {
      this._sleeping = !!v;
      if (v) this.getMotionManager().stopAllMotions();
    };

    return Model;
  }

  // 对外入口：初始化一个模型目录
  window.initLive2D = function (canvas, modelDir, model3Name) {
    return new Promise(function (resolve, reject) {
      var core = window.Live2DCubismCore;
      if (!core) return reject(new Error('Cubism Core 未加载（检查 Core 加载器 script）'));
      // 贴图以 premultiplied 方式上传，故画布也须 premultipliedAlpha:true（默认值），透明合成才正确
      var gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true })
            || canvas.getContext('experimental-webgl', { alpha: true, premultipliedAlpha: true });
      if (!gl) return reject(new Error('WebGL 不可用'));

      import(FRAMEWORK_URL).then(function (C) {
        C.CubismFramework.startUp(core);
        C.CubismFramework.initialize();
        var Model = L2DModel(C);
        var model = new Model();
        model._gl = gl;
        var sub = makeSubdelegate(canvas, gl);
        model.setSubdelegate(sub);
        // 让 _idParamXxx 有默认（呼吸参数引用）
        model._idParamAngleX = C.CubismFramework.getIdManager().getId(C.CubismDefaultParameterId.ParamAngleX);
        model._idParamAngleY = C.CubismFramework.getIdManager().getId(C.CubismDefaultParameterId.ParamAngleY);
        model.loadAll(modelDir, model3Name).then(function () {
          resolve(model);
        }).catch(function (e) { reject(e); });
      }).catch(function (e) { reject(e); });
    });
  };

  window.Live2DCtrl = window.Live2DCtrl || {};
})();
