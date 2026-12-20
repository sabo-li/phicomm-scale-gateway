function parseGateway(rawInput, fallbackPort) {
  const text = String(rawInput || '').trim();
  if (!text) {
    return { ok: false, error: '请填写网关地址（IP 或域名）' };
  }
  if (/\s/.test(text)) {
    return { ok: false, error: '网关地址不能包含空格' };
  }

  let scheme = 'http';
  let rest = text;
  const schemeMatch = text.match(/^(https?):\/\/(.+)$/i);
  if (schemeMatch) {
    scheme = schemeMatch[1].toLowerCase();
    rest = schemeMatch[2];
  } else if (/^[a-z]+:\/\//i.test(text)) {
    return { ok: false, error: '仅支持 http:// 或 https:// 协议' };
  }

  // 去掉末尾路径与斜杠（保留子路径如 https://example.com/scale）
  rest = rest.replace(/\/+$/, '');
  const slashIdx = rest.indexOf('/');
  const authority = slashIdx >= 0 ? rest.slice(0, slashIdx) : rest;
  const pathPrefix = slashIdx >= 0 ? rest.slice(slashIdx) : '';

  if (!authority) {
    return { ok: false, error: '网关主机地址不合法' };
  }

  let host = authority;
  let port = null;
  const colonIdx = authority.lastIndexOf(':');
  if (colonIdx > 0 && authority.indexOf(']') < 0) {
    const hostPart = authority.slice(0, colonIdx);
    const portPart = authority.slice(colonIdx + 1);
    if (!/^\d+$/.test(portPart)) {
      return { ok: false, error: '端口必须是 1–65535 的数字' };
    }
    const num = Number(portPart);
    if (num < 1 || num > 65535) {
      return { ok: false, error: '端口需在 1–65535 之间' };
    }
    host = hostPart;
    port = num;
  }

  if (!host || !/^[a-zA-Z0-9.-]+$/.test(host)) {
    return { ok: false, error: '主机名或 IP 格式不正确' };
  }

  const isIpv4 = /^(\d{1,3}\.){3}\d{1,3}$/.test(host);
  if (isIpv4) {
    const invalidOctet = host.split('.').some((n) => Number(n) > 255);
    if (invalidOctet) {
      return { ok: false, error: 'IPv4 地址段不能大于 255' };
    }
  }

  const defaultPort = scheme === 'https' ? 443 : (Number(fallbackPort) || 8088);
  let effectivePort = port;
  if (effectivePort === null && scheme === 'http' && !schemeMatch) {
    // 裸 IP 或局域网主机默认附带 8088（或传入端口）
    effectivePort = Number(fallbackPort) || 8088;
  }

  const omitPort = effectivePort === null ||
    (scheme === 'https' && effectivePort === 443) ||
    (scheme === 'http' && schemeMatch && effectivePort === 80);

  const hostPort = omitPort ? host : (host + ':' + effectivePort);
  const baseUrl = scheme + '://' + hostPort + pathPrefix;
  const display = scheme === 'https' || pathPrefix
    ? baseUrl
    : hostPort;

  return {
    ok: true,
    baseUrl,
    display,
    host,
    port: effectivePort || defaultPort,
    isHttps: scheme === 'https',
    isIpv4
  };
}

function getAppSafe() {
  try {
    return typeof getApp === 'function' ? getApp() : null;
  } catch (e) {
    return null;
  }
}

function base() {
  const app = getAppSafe();
  return (app && app.globalData && app.globalData.baseUrl) || '';
}

function currentToken() {
  const app = getAppSafe();
  return (app && app.globalData && app.globalData.gatewayToken) || '';
}

function requestBase(baseUrl, path, method, data, timeout, explicitToken) {
  return new Promise((resolve, reject) => {
    if (!baseUrl) {
      reject(new Error('未设置网关地址'));
      return;
    }
    const header = { 'content-type': 'application/json' };
    const tok = explicitToken !== undefined ? String(explicitToken || '').trim() : currentToken();
    if (tok) {
      header.Authorization = 'Bearer ' + tok;
    }
    wx.request({
      url: baseUrl + path,
      method: method || 'GET',
      data: data || undefined,
      timeout: timeout || 8000,
      header,
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data);
        } else if (res.statusCode === 401) {
          reject(new Error('访问口令无效，请在网关设置中检查口令'));
        } else {
          const msg = (res.data && (res.data.error || res.data.message)) || ('HTTP ' + res.statusCode);
          reject(new Error(msg));
        }
      },
      fail(err) {
        reject(new Error((err && err.errMsg) || '网络请求失败，请检查网络或网关地址'));
      }
    });
  });
}

function request(path, method, data) {
  return requestBase(base(), path, method, data);
}

function query(params) {
  const parts = [];
  Object.keys(params || {}).forEach((key) => {
    const value = params[key];
    if (value !== undefined && value !== null && value !== '') {
      parts.push(encodeURIComponent(key) + '=' + encodeURIComponent(value));
    }
  });
  return parts.length ? ('?' + parts.join('&')) : '';
}

function checkHealth(baseUrl, explicitToken) {
  const start = Date.now();
  return requestBase(baseUrl, '/api/health', 'GET', undefined, 5000, explicitToken).then((res) => {
    const authRequired = !!(res && res.auth_required);
    const info = {
      ok: !!(res && res.ok),
      version: (res && res.version) || '',
      authRequired,
      latencyMs: Math.max(1, Date.now() - start)
    };
    if (!authRequired) return info;
    return requestBase(baseUrl, '/api/status', 'GET', undefined, 5000, explicitToken).then(() => ({
      ok: info.ok,
      version: info.version,
      authRequired: true,
      latencyMs: Math.max(1, Date.now() - start)
    }));
  });
}

function getAllRecords() {
  const pageSize = 500;
  const all = [];
  const load = (offset) => request('/api/records' + query({ limit: pageSize, offset })).then((res) => {
    const items = (res && res.items) || [];
    items.forEach((item) => all.push(item));
    const total = Number(res && res.total) || 0;
    if (items.length === pageSize && all.length < total) {
      return load(offset + pageSize);
    }
    return all;
  });
  return load(0);
}

module.exports = {
  parseGateway,
  requestBase,
  checkHealth,
  getStatus() {
    return request('/api/status');
  },
  getLatest() {
    return request('/api/latest');
  },
  getRecords(params) {
    return request('/api/records' + query(params));
  },
  getAllRecords,
  recomputeRecords(id) {
    return request('/api/records/recompute', 'POST', id ? { id } : {});
  },
  getProfile() {
    return request('/api/profile');
  },
  saveProfile(profile) {
    return request('/api/profile', 'POST', profile);
  },
  getDevices() {
    return request('/api/devices');
  },
  bindDevice(mac, name) {
    return request('/api/devices', 'POST', { mac, name: name || '' });
  },
  unbindDevice(mac) {
    return request('/api/devices/' + encodeURIComponent(mac), 'DELETE');
  },
  deleteRecord(id) {
    return request('/api/records/' + id, 'DELETE');
  }
};
