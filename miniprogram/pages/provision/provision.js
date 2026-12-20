const esptouch = require('../../utils/esptouch');
const protocol = require('../../utils/protocol');
const api = require('../../utils/api');

const PORTS = [7551, 7552, 7553];
const GUIDE_MS = 2000;
const DATA_MS = 45000;
const TOTAL_MS = 65000;

function pad2(value) {
  return value < 10 ? '0' + value : '' + value;
}

function nowText() {
  const d = new Date();
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
}

function bandOf(freq) {
  if (freq >= 2400 && freq <= 2500) return '2.4G (' + freq + ' MHz)';
  if (freq >= 4900 && freq <= 5900) return '5G (' + freq + ' MHz)';
  if (freq > 0) return freq + ' MHz';
  return '未知';
}

function isPlaceholderBssid(value) {
  const norm = String(value || '').trim().toLowerCase().replace(/-/g, ':');
  return norm === '00:00:00:00:00:00' || norm === '02:00:00:00:00:00';
}

function isIpv4(value) {
  return /^(\d{1,3}\.){3}\d{1,3}$/.test(String(value || '').trim());
}

Page({
  data: {
    theme: 'dark',
    ssid: '',
    password: '',
    bssid: '',
    localIp: '',
    serverIp: '',
    serverPort: '30101',
    freq: 0,
    band: '未知',
    running: false,
    status: '待开始',
    step: 1,
    wifiState: 'unknown',
    wifiTitle: '请确认手机连的是 2.4G',
    wifiDesc: '体脂秤只支持 2.4G WiFi。',
    showPassword: false,
    showAdvanced: false,
    showLogs: false,
    isSuccess: false,
    errorText: '',
    progress: 0,
    progressText: '待开始',
    progressFail: false,
    wifiWarning: '',
    logs: []
  },

  onLoad(options) {
    const opts = options || {};
    const serverIp = opts.serverIp ? decodeURIComponent(opts.serverIp) : '';
    const serverPort = opts.serverPort ? String(opts.serverPort) : '30101';
    const app = typeof getApp === 'function' ? getApp() : null;
    const theme = app && app.getTheme ? app.getTheme() : 'dark';
    let fallbackIp = '';
    if (!serverIp && app) {
      const candidate = (app.globalData && app.globalData.gatewayIp) || wx.getStorageSync('gatewayIp') || '';
      if (isIpv4(candidate)) fallbackIp = candidate;
    }
    this.setData({
      theme,
      serverIp: serverIp || fallbackIp,
      serverPort,
      step: 1
    });

    this.sockets = [];
    this.sender = null;
    this.sendTimer = null;
    this.timeoutTimer = null;
    this.running = false;
    this.phase = 'idle';
    this.phaseStart = 0;
    this.packetIndex = 0;
    this.lastReplyAt = 0;
    this.sendWarned = false;

    wx.setKeepScreenOn({ keepScreenOn: true });
    this.log('配网新秤启动');
    this.log('请确认手机已连 2.4G，并允许微信使用定位/本地网络');
    this.readWifi();
  },

  onShow() {
    const app = typeof getApp === 'function' ? getApp() : null;
    const theme = app && app.getTheme ? app.getTheme() : 'dark';
    if (theme !== this.data.theme) this.setData({ theme });
  },

  syncTheme(theme) {
    if (theme && theme !== this.data.theme) this.setData({ theme });
  },

  onUnload() {
    this.stop(false);
  },

  log(line) {
    const text = '[' + nowText() + '] ' + line;
    const logs = this.data.logs.concat([text]).slice(-300);
    this.setData({ logs });
    console.log(text);
  },

  onInput(event) {
    const field = event.currentTarget.dataset.field;
    const value = event.detail.value;
    if (!field) return;
    const patch = {};
    patch[field] = value;
    this.setData(patch);
  },

  togglePassword() {
    this.setData({ showPassword: !this.data.showPassword });
  },

  setProgress(percent, text, fail) {
    const patch = {
      progress: Math.max(0, Math.min(100, percent)),
      progressText: text
    };
    if (typeof fail === 'boolean') patch.progressFail = fail;
    this.setData(patch);
  },

  nextStep() {
    if (this.data.step === 1) {
      if (this.data.wifiState === 'bad') {
        wx.showModal({
          title: '请先切到 2.4G',
          content: '体脂秤只支持 2.4G。切换 WiFi 后，先关闭再打开手机 Wi-Fi，再点“重新读取”。',
          showCancel: false,
          confirmText: '知道了'
        });
        return;
      }
      if (this.data.wifiState === 'unknown') {
        wx.showModal({
          title: '确认是 2.4G',
          content: 'iOS 读不到当前频段。请确认手机连的是 2.4G，而不是 5G；如果不确定，先关 5G 或拆 SSID。',
          confirmText: '已确认',
          success: (res) => {
            if (res.confirm) this.setData({ step: 2 });
          }
        });
        return;
      }
      this.setData({ step: 2 });
      return;
    }
    if (this.data.step === 2) {
      this.setData({ step: 3 });
      return;
    }
    if (this.data.step === 3) {
      this.start();
    }
  },

  prevStep() {
    if (this.running) return;
    if (this.data.step > 1) {
      this.setData({ step: this.data.step - 1 });
    }
  },

  toggleAdvanced() {
    this.setData({ showAdvanced: !this.data.showAdvanced });
  },

  toggleLogs() {
    this.setData({ showLogs: !this.data.showLogs });
  },

  finish() {
    wx.switchTab({ url: '/pages/index/index' });
  },

  retry() {
    this.setData({
      step: 3,
      progress: 0,
      progressText: '准备',
      progressFail: false,
      isSuccess: false,
      errorText: ''
    });
  },

  backToStart() {
    this.setData({
      step: 1,
      progress: 0,
      progressText: '待开始',
      progressFail: false,
      isSuccess: false,
      errorText: ''
    });
    this.readWifi();
  },

  cancel() {
    if (!this.running) return;
    this.setData({ errorText: '已取消配网' });
    this.stop(false);
    this.setData({ step: 3 });
  },

  readWifi() {
    const self = this;
    this.log('读取 WiFi 信息...');

    wx.getLocalIPAddress({
      success(res) {
        const ip = res.localip || '';
        self.setData({ localIp: ip });
        self.log('本机局域网 IP: ' + (ip || '(空)'));
      },
      fail(err) {
        self.log('getLocalIPAddress 失败: ' + JSON.stringify(err));
      }
    });

    wx.authorize({
      scope: 'scope.userLocation',
      success() {},
      fail() {
        self.log('未授权定位，WiFi 信息可能读不到，可手动填写');
      }
    });

    wx.startWifi({
      success() {
        wx.getConnectedWifi({
          partialInfo: true,
          success(res) {
            const wifi = res.wifi || {};
            const freq = wifi.frequency || 0;
            const is24g = freq >= 2400 && freq <= 2500;
            let warning = '';
            let wifiState = 'unknown';
            let wifiTitle = '请确认手机连的是 2.4G';
            let wifiDesc = 'iOS 读不到频段时，请手动确认手机在 2.4G；切换频段后先关闭再打开手机 Wi-Fi。';
            if (is24g) {
              wifiState = 'ok';
              wifiTitle = '已连接 2.4G';
              wifiDesc = '可以继续下一步。';
            } else if (freq > 0) {
              wifiState = 'bad';
              wifiTitle = '现在是 5G';
              wifiDesc = '体脂秤只支持 2.4G，请先切换 WiFi。切换后先关闭再打开手机 Wi-Fi，再点“重新读取”。';
              warning = '当前是 5G。请切到 2.4G；切换后先关闭再打开手机 Wi-Fi，再点“重新读取”。';
            } else {
              wifiDesc = 'iOS 读不到频段。请确认手机在 2.4G；如果路由器从双频合一改为分开，先关闭再打开手机 Wi-Fi，再点“重新读取”。';
              warning = wifiDesc;
            }
            const patch = {
              freq,
              band: bandOf(freq),
              wifiWarning: warning,
              wifiState,
              wifiTitle,
              wifiDesc
            };
            if (wifi.SSID) patch.ssid = wifi.SSID;
            if (wifi.BSSID && !isPlaceholderBssid(wifi.BSSID)) {
              patch.bssid = wifi.BSSID;
            } else if (wifi.BSSID && isPlaceholderBssid(wifi.BSSID)) {
              patch.wifiWarning = '系统返回了占位 BSSID（' + wifi.BSSID + '），通常是未开启微信定位权限所致。请打开手机定位并允许微信获取位置后再点“重新读取”，或在高级设置里手动填 2.4G BSSID。';
              self.log('警告：检测到系统占位 BSSID ' + wifi.BSSID + '，已忽略');
            }
            self.setData(patch);
            self.log('当前 WiFi: ' + (wifi.SSID || '(空)') + ' / ' + (wifi.BSSID || '(BSSID 空)') + ' / ' + bandOf(freq));
            if (!is24g) {
              self.log('警告：' + warning);
            }
          },
          fail(err) {
            self.log('getConnectedWifi 失败: ' + JSON.stringify(err));
            self.setData({
              wifiWarning: '读不到当前 WiFi。请手动填 SSID/BSSID，并确认手机在 2.4G；切换 Wi-Fi 后先关闭再打开手机 Wi-Fi，再点“重新读取”。',
              wifiState: 'unknown',
              wifiTitle: '读不到当前 WiFi',
              wifiDesc: '请手动填 SSID/BSSID，并确认手机在 2.4G。'
            });
            self.log('可手动填写 SSID/BSSID，继续测试');
          }
        });
      },
      fail(err) {
        self.log('startWifi 失败: ' + JSON.stringify(err));
        self.setData({
          wifiWarning: 'startWifi 失败。请手动填 SSID/BSSID，并确认手机在 2.4G。',
          wifiState: 'unknown',
          wifiTitle: '读不到当前 WiFi',
          wifiDesc: '请手动填 SSID/BSSID，并确认手机在 2.4G。'
        });
      }
    });
  },

  start() {
    if (this.running) return;

    const ssid = String(this.data.ssid || '').trim();
    const password = String(this.data.password || '');
    const bssid = String(this.data.bssid || '').trim();
    const serverIp = String(this.data.serverIp || '').trim();
    const serverPort = Number(this.data.serverPort || 30101);

    if (!ssid) {
      wx.showToast({ title: '请填 SSID', icon: 'none' });
      return;
    }
    if (!password) {
      wx.showToast({ title: '请填 WiFi 密码', icon: 'none' });
      return;
    }
    if (!bssid || isPlaceholderBssid(bssid)) {
      this.setData({ showAdvanced: true });
      wx.showModal({
        title: '需要真实的 2.4G BSSID',
        content: isPlaceholderBssid(bssid)
          ? '当前读到的是系统占位 BSSID（' + bssid + '），体脂秤无法完成配网。请先开启手机定位与微信位置权限后重新读取，或在高级设置中手动填写路由器 2.4G 的 BSSID。'
          : '未能自动读取 2.4G 路由器 BSSID，请在下方高级设置中手动填写。',
        showCancel: false,
        confirmText: '知道了'
      });
      return;
    }
    if (!serverIp) {
      this.setData({ showAdvanced: true });
      wx.showToast({ title: '请在高级设置里填服务器 IP', icon: 'none' });
      return;
    }
    if (!Number.isInteger(serverPort) || serverPort < 1 || serverPort > 65535) {
      wx.showToast({ title: '端口不合法', icon: 'none' });
      return;
    }

    if (this.data.freq && (this.data.freq < 2400 || this.data.freq > 2500)) {
      wx.showModal({
        title: '请先连接 2.4G',
        content: '当前是 5G。切换 Wi-Fi 后先关闭再打开手机 Wi-Fi，再点“重新读取”，确认 BSSID 刷新后再开始。',
        showCancel: false
      });
      return;
    }

    this.setData({
      progress: 0,
      progressText: '准备',
      progressFail: false,
      status: '准备...'
    });
    this.setProgress(5, '准备广播');

    if (!this.data.localIp) {
      const self = this;
      wx.getLocalIPAddress({
        success(res) {
          const ip = res.localip || '';
          if (!ip) {
            wx.showToast({ title: '拿不到本机 IP，请手动填', icon: 'none' });
            return;
          }
          self.setData({ localIp: ip });
          self.prepare(ssid, password, bssid, ip, serverIp, serverPort);
        },
        fail(err) {
          self.log('getLocalIPAddress 失败: ' + JSON.stringify(err));
          wx.showToast({ title: '请手动填本机 IP', icon: 'none' });
        }
      });
      return;
    }

    this.prepare(ssid, password, bssid, this.data.localIp, serverIp, serverPort);
  },

  prepare(ssid, password, bssid, localIp, serverIp, serverPort) {
    try {
      protocol.parseIP(localIp);
      protocol.parseIP(serverIp);
      this.packets = esptouch.buildPackets(ssid, bssid, password, localIp);
    } catch (err) {
      this.log('参数错误: ' + err.message);
      wx.showToast({ title: err.message, icon: 'none' });
      return;
    }

    this.log('开始配网：SSID=' + ssid + ' BSSID=' + bssid);
    this.log('本机 IP=' + localIp + ' 服务器=' + serverIp + ':' + serverPort);
    this.log('Guide 包=' + this.packets.guide.length + '  Data 包=' + this.packets.data.length);
    this.setProgress(8, '初始化 UDP');

    this.setData({
      step: 4,
      running: true,
      status: '监听 7551~7553...',
      isSuccess: false,
      errorText: '',
      showLogs: false,
      progress: 0,
      progressText: '准备',
      progressFail: false
    });
    this.running = true;
    this.phase = 'guide';
    this.phaseStart = Date.now();
    this.packetIndex = 0;
    this.lastReplyAt = 0;
    this.sendWarned = false;
    this.ports = [];

    this.bindPorts();
    if (!this.sockets.length) {
      this.log('三个端口都不可用，停止');
      const message = 'UDP 端口被占用，关闭其他配网 App 后再试。';
      this.setData({ errorText: message });
      this.setProgress(100, message, true);
      this.stop(false);
      return;
    }
    this.setProgress(15, 'UDP 监听已启动');

    try {
      this.sender = wx.createUDPSocket();
      this.sender.bind();
      this.log('广播 socket 已创建');
    } catch (err) {
      this.log('创建广播 socket 失败: ' + err.message);
      const message = '创建 UDP 广播失败，退出重试。';
      this.setData({ errorText: message });
      this.setProgress(100, message, true);
      this.stop(false);
      return;
    }
    this.setProgress(20, '开始广播');

    this.sendTimer = setTimeout(() => this.tickSend(), 0);
    this.timeoutTimer = setTimeout(() => {
      this.log('65 秒未收到 0x20 确认，停止');
      const message = '没有收到秤的回应。确认手机在 2.4G、BSSID 已刷新、秤还在配网状态，再试一次。';
      this.setData({ errorText: message });
      this.setProgress(100, message, true);
      this.stop(false);
    }, TOTAL_MS);
  },

  bindPorts() {
    for (let i = 0; i < PORTS.length; i += 1) {
      const port = PORTS[i];
      try {
        const socket = wx.createUDPSocket();
        const bound = socket.bind(port);
        socket.onMessage((res) => this.onUdp(socket, res));
        this.sockets.push({ socket, port: bound });
        this.log('UDP 监听已启动: ' + bound);
      } catch (err) {
        this.log('端口 ' + port + ' 不可用: ' + err.message);
      }
    }
  },

  tickSend() {
    if (!this.running) return;

    const now = Date.now();
    if (this.phase === 'guide' && this.data.progress < 25) {
      this.setProgress(25, '发送 Guide');
    }
    if (this.phase === 'guide' && now - this.phaseStart >= GUIDE_MS) {
      this.phase = 'data';
      this.phaseStart = now;
      this.packetIndex = 0;
      this.log('Guide 结束，开始发 Data');
      this.setProgress(40, '发送 Data');
    }
    if (this.phase === 'data' && now - this.phaseStart >= DATA_MS) {
      this.phase = 'done';
      this.log('Esptouch 发送结束，继续等秤的 32B 握手');
      this.setProgress(60, '等待秤的 32B 握手');
    }
    if (this.phase === 'done') {
      this.sendTimer = setTimeout(() => this.tickSend(), 500);
      return;
    }

    const list = this.phase === 'guide' ? this.packets.guide : this.packets.data;
    const packet = list[this.packetIndex % list.length];
    this.packetIndex += 1;
    this.sendPacket(packet);
    this.sendTimer = setTimeout(() => this.tickSend(), 8);
  },

  sendPacket(packet) {
    if (!this.sender || !this.running) return;
    const self = this;
    this.sender.send({
      address: '255.255.255.255',
      port: 7001,
      message: packet.buffer,
      setBroadcast: true,
      fail(err) {
        if (!self.sendWarned) {
          self.sendWarned = true;
          self.log('广播发送失败: ' + JSON.stringify(err));
        }
      }
    });
  },

  onUdp(socket, res) {
    let bytes;
    try {
      bytes = new Uint8Array(res.message);
    } catch (err) {
      this.log('收到无法解析的 message: ' + err.message);
      return;
    }

    const info = res.remoteInfo || {};
    this.log('收到 ' + bytes.length + 'B 来自 ' + (info.address || '?') + ':' + (info.port || '?'));
    this.log('  HEX ' + protocol.toHex(bytes));

    const handshake = protocol.parseHandshake(bytes);
    if (!handshake) {
      this.log('  -> 解析失败（长度/CRC/类型不匹配）');
      return;
    }

    this.log('  -> type=0x' + handshake.type.toString(16).toUpperCase() + ' MAC=' + handshake.mac);

    if (handshake.type === 0x10) {
      this.setProgress(75, '收到秤握手，正在绑定设备');
      const now = Date.now();
      if (now - this.lastReplyAt < 500) {
        this.log('  -> 500ms 内重复 0x10，先不回');
        return;
      }
      this.lastReplyAt = now;
      this.bindAndReply(handshake, socket, info);
      return;
    }

    if (handshake.type === 0x20) {
      this.log('收到 0x20 确认，配网完成');
      this.setProgress(100, '配网成功', false);
      this.stop(true);
    }
  },

  bindAndReply(handshake, socket, info) {
    const mac = handshake.mac;
    const serverIp = String(this.data.serverIp || '').trim();
    const app = getApp();
    const g = (app && app.globalData) || {};
    let baseUrl = '';
    if (g.baseUrl && /^https:\/\//i.test(g.baseUrl)) {
      baseUrl = g.baseUrl;
    } else if (g.baseUrl && g.gatewayIp === serverIp && g.gatewayPort && g.gatewayPort !== 443) {
      baseUrl = g.baseUrl;
    } else {
      baseUrl = 'http://' + serverIp + ':8088';
    }
    const tail = String(mac || '').replace(/[^0-9a-fA-F]/g, '').slice(-4).toUpperCase();
    const name = '体脂秤 ' + (tail || '');
    this.log('绑定设备 ' + mac + ' 到 ' + baseUrl);
    api.requestBase(baseUrl, '/api/devices', 'POST', { mac, name }).then(() => {
      if (typeof getApp === 'function' && getApp().markDataDirty) {
        getApp().markDataDirty();
      }
      this.log('  -> 绑定成功');
      const reply = protocol.buildServerReply(
        handshake.mac,
        this.data.serverIp,
        Number(this.data.serverPort),
        handshake.product
      );
      const self = this;
      socket.send({
        address: info.address,
        port: 7550,
        message: reply.buffer,
        success() {
          self.log('  -> 已回 48B 到 ' + info.address + ':7550');
          self.setProgress(85, '已回 48B，等秤确认');
        },
        fail(err) {
          self.log('  -> 48B 回包失败: ' + JSON.stringify(err));
        }
      });
      this.setData({ status: '已绑定，等秤 TCP 连网关' });
    }).catch((err) => {
      const message = '设备绑定失败：' + ((err && err.message) || '网关不可用');
      this.log('  -> ' + message);
      this.setProgress(100, message, true);
      wx.showToast({ title: '绑定失败，请重试', icon: 'none' });
      this.stop(false);
    });
  },

  stopTap() {
    this.stop(false);
  },

  stop(success) {
    const wasRunning = this.running;
    this.running = false;
    if (success) {
      if (typeof getApp === 'function') {
        const app = getApp();
        const serverIp = String(this.data.serverIp || '').trim();
        if (app && app.globalData && !app.globalData.baseUrl && isIpv4(serverIp) && app.setGateway) {
          app.setGateway(serverIp, 8088);
          this.log('已自动保存网关地址 http://' + serverIp + ':8088');
        }
      }
      this.setProgress(100, '配网成功', false);
      this.setData({
        step: 4,
        isSuccess: true,
        errorText: '',
        running: false,
        status: '成功'
      });
    } else {
      const errorText = this.data.errorText || '配网没有完成，请重试。';
      if (!this.data.progressFail) {
        this.setProgress(100, errorText, true);
      }
      this.setData({
        step: 4,
        isSuccess: false,
        errorText,
        running: false,
        status: '已停止'
      });
    }

    if (this.sendTimer) {
      clearTimeout(this.sendTimer);
      this.sendTimer = null;
    }
    if (this.timeoutTimer) {
      clearTimeout(this.timeoutTimer);
      this.timeoutTimer = null;
    }
    if (this.sender) {
      try { this.sender.close(); } catch (err) {}
      this.sender = null;
    }
    for (let i = 0; i < this.sockets.length; i += 1) {
      try { this.sockets[i].socket.close(); } catch (err) {}
    }
    this.sockets = [];

    wx.setKeepScreenOn({ keepScreenOn: false });
    if (wasRunning) {
      this.log(success ? '配网成功' : '已停止');
    }
  },

  copyLogs() {
    wx.setClipboardData({
      data: this.data.logs.join('\n'),
      success() {
        wx.showToast({ title: '日志已复制', icon: 'none' });
      }
    });
  },

  clearLogs() {
    this.setData({ logs: [] });
  }
});
