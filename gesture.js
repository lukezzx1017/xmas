// 特斯拉车内摄像头 / 电脑摄像头 MediaPipe Hands 手势联动模块
export class GestureController {
  constructor({ videoEl, canvasEl, labelEl, onGesture, onHandMove, onStatus }) {
    this.videoEl = videoEl;
    this.canvasEl = canvasEl;
    this.ctx = canvasEl.getContext('2d');
    this.labelEl = labelEl;
    this.onGesture = onGesture;
    this.onHandMove = onHandMove;
    this.onStatus = onStatus;

    this.hands = null;
    this.stream = null;
    this.active = false;
    this.rafId = null;
    this.isProcessing = false;

    // 防抖状态，防止车内光线晃动导致频繁误触发
    this.lastRawGesture = null;
    this.stableCount = 0;
    this.activeGesture = null;
    this.lastThumbsUpTime = 0;
  }

  async start() {
    if (this.active) return true;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.onStatus?.('当前浏览器不支持摄像头 API，已切换触控模式');
      return false;
    }

    try {
      // 低分辨率 320x240 既足够手势识别，又能保证特斯拉车机 60fps 流畅渲染
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 320 },
          height: { ideal: 240 },
          frameRate: { ideal: 24, max: 30 }
        },
        audio: false
      });

      this.videoEl.srcObject = this.stream;
      await this.videoEl.play();

      if (typeof window.Hands === 'undefined') {
        this.onStatus?.('手势模型加载失败（请检查网络），已切换触控模式');
        this.stop();
        return false;
      }

      if (!this.hands) {
        this.hands = new window.Hands({
          locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
        });
        this.hands.setOptions({
          maxNumHands: 1,
          modelComplexity: 0, // 0=轻量极速版，最适合车机浏览器
          minDetectionConfidence: 0.65,
          minTrackingConfidence: 0.55
        });
        this.hands.onResults((results) => this._handleResults(results));
      }

      this.active = true;
      this.onStatus?.('📷 车内镜头手势联动已开启');
      this._loop();
      return true;
    } catch (err) {
      console.warn('Camera init failed:', err);
      this.onStatus?.('未获取到摄像头权限（车机需在 P 挡授权），已切换触控模式');
      return false;
    }
  }

  stop() {
    this.active = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.videoEl.srcObject = null;
    this.ctx.clearRect(0, 0, this.canvasEl.width, this.canvasEl.height);
    this.labelEl.textContent = '手势已关闭';
  }

  _loop() {
    if (!this.active) return;
    if (this.videoEl.readyState >= 2 && !this.isProcessing) {
      this.isProcessing = true;
      this.hands.send({ image: this.videoEl })
        .catch(() => {})
        .finally(() => {
          this.isProcessing = false;
        });
    }
    this.rafId = requestAnimationFrame(() => this._loop());
  }

  _handleResults(results) {
    const w = this.canvasEl.width;
    const h = this.canvasEl.height;
    this.ctx.clearRect(0, 0, w, h);

    const landmarks = results.multiHandLandmarks?.[0];
    if (!landmarks) {
      this.labelEl.textContent = '举手即可联动 ✨';
      this.stableCount = 0;
      this.lastRawGesture = null;
      return;
    }

    // 绘制极简发光手部关节点
    this._drawHand(landmarks, w, h);

    // 掌心位置（中指根部 9 号点）用于平滑旋转 3D 视角
    const palm = landmarks[9];
    // 镜像后的 x (0~1 -> -1~1)
    const normX = (0.5 - palm.x) * 2;
    const normY = (palm.y - 0.5) * 2;
    this.onHandMove?.(normX, normY);

    // 识别手势类型
    const gesture = this._classifyGesture(landmarks);
    if (gesture && gesture === this.lastRawGesture) {
      this.stableCount++;
    } else {
      this.lastRawGesture = gesture;
      this.stableCount = 1;
    }

    // 连续 6 帧稳定才触发切换
    if (this.stableCount === 6 && gesture) {
      if (gesture === 'thumbs_up') {
        const now = Date.now();
        if (now - this.lastThumbsUpTime > 1500) {
          this.lastThumbsUpTime = now;
          this.labelEl.textContent = '👍 点赞 · 切换炫光色调';
          this.onGesture?.('palette');
        }
      } else if (gesture !== this.activeGesture) {
        this.activeGesture = gesture;
        const labelMap = {
          tree: '✊ 握拳 · 汇聚圣诞树',
          explode: '🖐️ 张掌 · 星海爆开',
          letterK: '✌️ 比耶 · 汇聚 K 音符',
          heart: '👌 捏合 · 星空爱心'
        };
        this.labelEl.textContent = labelMap[gesture] || '手势识别中';
        this.onGesture?.(gesture);
      }
    }
  }

  _classifyGesture(lm) {
    const dist = (a, b) => Math.hypot(lm[a].x - lm[b].x, lm[a].y - lm[b].y);

    // 判断四根手指是否伸直（指尖到腕部距离 > 第二关节到腕部距离 * 1.08）
    const indexUp = dist(8, 0) > dist(6, 0) * 1.12;
    const middleUp = dist(12, 0) > dist(10, 0) * 1.12;
    const ringUp = dist(16, 0) > dist(14, 0) * 1.12;
    const pinkyUp = dist(20, 0) > dist(18, 0) * 1.12;

    // 拇指伸直判断（拇指尖距离小指根部较远）
    const thumbOpen = dist(4, 17) > dist(3, 17) * 1.18;
    const thumbUpVertical = lm[4].y < lm[3].y && lm[3].y < lm[2].y && lm[4].y < lm[5].y;

    // 捏合/比心：大拇指尖(4)与食指尖(8)非常接近
    const pinchDist = dist(4, 8);
    const palmSize = dist(0, 9) + 0.001;
    const isPinch = pinchDist / palmSize < 0.28;

    // 1. 捏合 / 比心 -> 星空爱心
    if (isPinch && (middleUp || ringUp || !pinkyUp)) {
      return 'heart';
    }
    // 2. 张开五指 -> 爆开星海
    if (indexUp && middleUp && ringUp && pinkyUp) {
      return 'explode';
    }
    // 3. 剪刀手（食指+中指伸直，无名指+小指弯曲）-> 汇聚字母 K 音符
    if (indexUp && middleUp && !ringUp && !pinkyUp) {
      return 'letterK';
    }
    // 4. 竖大拇指 -> 切换色调
    if (thumbUpVertical && !indexUp && !middleUp && !ringUp && !pinkyUp) {
      return 'thumbs_up';
    }
    // 5. 握拳 -> 汇聚圣诞树
    if (!indexUp && !middleUp && !ringUp && !pinkyUp && !thumbOpen) {
      return 'tree';
    }
    return null;
  }

  _drawHand(lm, w, h) {
    const connections = [
      [0,1],[1,2],[2,3],[3,4],
      [0,5],[5,6],[6,7],[7,8],
      [5,9],[9,10],[10,11],[11,12],
      [9,13],[13,14],[14,15],[15,16],
      [13,17],[17,18],[18,19],[19,20],[0,17]
    ];
    this.ctx.strokeStyle = 'rgba(125, 211, 252, 0.78)';
    this.ctx.lineWidth = 1.6;
    this.ctx.beginPath();
    for (const [a, b] of connections) {
      this.ctx.moveTo(lm[a].x * w, lm[a].y * h);
      this.ctx.lineTo(lm[b].x * w, lm[b].y * h);
    }
    this.ctx.stroke();

    this.ctx.fillStyle = '#fde68a';
    for (const pt of lm) {
      this.ctx.beginPath();
      this.ctx.arc(pt.x * w, pt.y * h, 2.3, 0, Math.PI * 2);
      this.ctx.fill();
    }
  }
}
