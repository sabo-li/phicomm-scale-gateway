// S7 UDP handshake and 48-byte server-address reply.
// Pure JS: no wx APIs, so it can be unit-tested with Node.

const XOR_KEY = 0x55;

function xorBytes(bytes) {
  const out = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i += 1) {
    out[i] = bytes[i] ^ XOR_KEY;
  }
  return out;
}

function crc16Modbus(bytes) {
  let crc = 0xFFFF;
  for (let i = 0; i < bytes.length; i += 1) {
    crc ^= bytes[i];
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc & 1) ? ((crc >> 1) ^ 0xA001) : (crc >> 1);
    }
  }
  return crc & 0xFFFF;
}

function parseIP(value) {
  const parts = String(value || '').trim().split('.');
  if (parts.length !== 4) {
    throw new Error('IPv4 格式应为 192.168.1.10');
  }
  return Uint8Array.from(parts.map((part) => {
    if (!/^[0-9]{1,3}$/.test(part)) {
      throw new Error('IPv4 段不是数字: ' + part);
    }
    const number = Number(part);
    if (number > 255) {
      throw new Error('IPv4 段超出 255: ' + part);
    }
    return number;
  }));
}

function parseMAC(value) {
  const parts = String(value || '').trim().split(':');
  if (parts.length !== 6) {
    throw new Error('MAC 格式错误: ' + value);
  }
  return Uint8Array.from(parts.map((part) => {
    if (!/^[0-9a-fA-F]{2}$/.test(part)) {
      throw new Error('MAC 段不是两位十六进制: ' + part);
    }
    return parseInt(part, 16);
  }));
}

function toHex(bytes) {
  const parts = [];
  for (let i = 0; i < bytes.length; i += 1) {
    parts.push((bytes[i] & 0xFF).toString(16).padStart(2, '0').toUpperCase());
  }
  return parts.join(' ');
}

function toString(bytes) {
  return bytes.map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : '.')).join('');
}

function parseHandshake(message) {
  const packet = message instanceof Uint8Array ? message : new Uint8Array(message);
  if (packet.length < 32) {
    return null;
  }
  const plain = xorBytes(packet.slice(0, 32));
  if (plain[0] !== 0x55 || plain[1] !== 0xAA || plain[26] !== 0x00) {
    return null;
  }
  const want = ((plain[30] & 0xFF) << 8) | (plain[31] & 0xFF);
  if (crc16Modbus(plain.slice(2, 28)) !== want) {
    return null;
  }
  const type = plain[27] & 0xFF;
  if (type !== 0x10 && type !== 0x20) {
    return null;
  }
  const mac = Array.from(plain.slice(12, 18))
    .map((b) => (b & 0xFF).toString(16).padStart(2, '0').toUpperCase())
    .join(':');
  const product = plain.slice(4, 12);
  return { type, mac, product, plain };
}

function buildServerReply(mac, serverIp, serverPort, product) {
  const macBytes = parseMAC(mac);
  const ipBytes = parseIP(serverIp);
  const port = Number(serverPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('端口必须在 1~65535');
  }

  const packet = new Uint8Array(48);
  packet[0] = 0x55;
  packet[1] = 0xAA;
  packet[2] = 0x00;
  packet[3] = 48;
  if (product && product.length === 8) {
    packet.set(product, 4);
  } else {
    packet.set([0, 0, 0, 1, 0, 0, 0, 1], 4);
  }
  packet.set(macBytes, 18);
  packet[26] = 0x40;
  packet[27] = 0x10;
  packet.set(ipBytes, 28);
  packet[32] = (port >> 8) & 0xFF;
  packet[33] = port & 0xFF;

  const crc = crc16Modbus(packet.slice(2, 44));
  packet[46] = (crc >> 8) & 0xFF;
  packet[47] = crc & 0xFF;

  return xorBytes(packet);
}

function buildHandshakeForTest(mac, product, type) {
  const packet = new Uint8Array(32);
  packet[0] = 0x55;
  packet[1] = 0xAA;
  packet[2] = 0x00;
  packet[3] = 32;
  packet.set(product, 4);
  packet.set(parseMAC(mac), 12);
  packet[18] = 0xFF;
  packet[19] = 0xFF;
  packet[20] = 0xFF;
  packet[21] = 0xFF;
  packet[22] = 0xFF;
  packet[23] = 0xFF;
  packet[26] = 0x00;
  packet[27] = type;
  const crc = crc16Modbus(packet.slice(2, 28));
  packet[30] = (crc >> 8) & 0xFF;
  packet[31] = crc & 0xFF;
  return xorBytes(packet);
}

module.exports = {
  xorBytes,
  crc16Modbus,
  parseIP,
  parseMAC,
  toHex,
  toString,
  parseHandshake,
  buildServerReply,
  buildHandshakeForTest
};
