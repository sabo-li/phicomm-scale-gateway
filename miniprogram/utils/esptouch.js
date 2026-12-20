// Esptouch v0.3 packet generator, ported from the Rust implementation.
// Pure JS: no wx APIs, so it can be unit-tested with Node.

const CRC8_TABLE = (() => {
  const table = new Uint8Array(256);
  for (let dividend = 0; dividend < 256; dividend += 1) {
    let remainder = dividend;
    for (let bit = 0; bit < 8; bit += 1) {
      remainder = (remainder & 1) ? ((remainder >> 1) ^ 0x8C) : (remainder >> 1);
    }
    table[dividend] = remainder & 0xFF;
  }
  return table;
})();

function crc8(bytes) {
  let crc = 0;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC8_TABLE[(bytes[i] ^ crc) & 0xFF];
  }
  return crc;
}

function dataCode(value, index) {
  const checksum = crc8([value & 0xFF, index & 0xFF]);
  return Uint8Array.from([
    0x00,
    ((checksum >> 4) << 4) | ((value >> 4) & 0x0F),
    0x01,
    index & 0xFF,
    0x00,
    ((checksum & 0x0F) << 4) | (value & 0x0F)
  ]);
}

function datumCodes(ssidBytes, bssidBytes, passwordBytes, ipBytes) {
  const totalLen = 5 + ipBytes.length + passwordBytes.length + ssidBytes.length;
  if (totalLen > 127) {
    throw new Error('SSID/密码太长（Esptouch 序列号上限 127）');
  }

  const codes = [];
  let totalXor = 0;

  function push(value, index) {
    codes.push(dataCode(value, index));
    totalXor ^= value;
  }

  push(totalLen, 0);
  push(passwordBytes.length, 1);
  push(crc8(ssidBytes), 2);
  push(crc8(bssidBytes), 3);

  for (let i = 0; i < ipBytes.length; i += 1) {
    push(ipBytes[i], 5 + i);
  }
  for (let i = 0; i < passwordBytes.length; i += 1) {
    push(passwordBytes[i], 5 + ipBytes.length + i);
  }
  for (let i = 0; i < ssidBytes.length; i += 1) {
    push(ssidBytes[i], 5 + ipBytes.length + passwordBytes.length + i);
  }

  codes.splice(4, 0, dataCode(totalXor, 4));

  let insertAt = 5;
  for (let i = 0; i < 6; i += 1) {
    const index = totalLen + i;
    if (index > 127) {
      throw new Error('SSID/密码太长，BSSID 序列号超过 127');
    }
    codes.splice(insertAt, 0, dataCode(bssidBytes[i], index));
    insertAt += 4;
  }

  return codes;
}

function utf8Bytes(value) {
  const encoded = encodeURIComponent(String(value));
  const bytes = [];
  for (let i = 0; i < encoded.length; i += 1) {
    if (encoded[i] === '%') {
      bytes.push(parseInt(encoded.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(encoded.charCodeAt(i));
    }
  }
  return Uint8Array.from(bytes);
}

function parseBSSID(value) {
  const parts = String(value || '').trim().split(/[:\-]/);
  if (parts.length !== 6) {
    throw new Error('BSSID 格式应为 AA:BB:CC:DD:EE:FF');
  }
  return Uint8Array.from(parts.map((part) => {
    if (!/^[0-9a-fA-F]{1,2}$/.test(part)) {
      throw new Error('BSSID 段不是十六进制: ' + part);
    }
    return parseInt(part, 16);
  }));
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

function buildPackets(ssid, bssid, password, localIp) {
  const ssidBytes = utf8Bytes(ssid);
  const passwordBytes = utf8Bytes(password);
  const bssidBytes = parseBSSID(bssid);
  const ipBytes = parseIP(localIp);

  const codes = datumCodes(ssidBytes, bssidBytes, passwordBytes, ipBytes);

  const guide = [515, 514, 513, 512].map((length) => {
    const packet = new Uint8Array(length);
    packet.fill(0x31);
    return packet;
  });

  const data = [];
  codes.forEach((code) => {
    for (let i = 0; i < 6; i += 2) {
      const length = ((code[i] & 0xFF) << 8) | (code[i + 1] & 0xFF);
      const packet = new Uint8Array(length + 40);
      packet.fill(0x31);
      data.push(packet);
    }
  });

  return { guide, data };
}

module.exports = {
  crc8,
  dataCode,
  datumCodes,
  utf8Bytes,
  parseBSSID,
  parseIP,
  buildPackets
};
