//! ESP-TOUCH（Esptouch v0.3）报文生成，按乐鑫 Java 实现逐字段移植。
//!
//! 参考：Elliont/feixun_s7_wifi_setup 内的 com.espressif.iot.esptouch。

use std::net::Ipv4Addr;
use std::sync::OnceLock;

fn crc8_table() -> &'static [u8; 256] {
    static TABLE: OnceLock<[u8; 256]> = OnceLock::new();
    TABLE.get_or_init(|| {
        let mut table = [0u8; 256];
        for (dividend, slot) in table.iter_mut().enumerate() {
            let mut remainder = dividend as u16;
            for _ in 0..8 {
                remainder = if remainder & 1 != 0 {
                    (remainder >> 1) ^ 0x8C
                } else {
                    remainder >> 1
                };
            }
            *slot = remainder as u8;
        }
        table
    })
}

pub fn crc8(data: &[u8]) -> u8 {
    let table = crc8_table();
    let mut crc: u8 = 0;
    for &byte in data {
        crc = table[(byte ^ crc) as usize];
    }
    crc
}

pub fn data_code(value: u8, index: u8) -> [u8; 6] {
    let checksum = crc8(&[value, index]);
    [
        0x00,
        ((checksum >> 4) << 4) | (value >> 4),
        0x01,
        index,
        0x00,
        ((checksum & 0x0F) << 4) | (value & 0x0F),
    ]
}

fn push(codes: &mut Vec<[u8; 6]>, total_xor: &mut u8, value: u8, index: u8) {
    codes.push(data_code(value, index));
    *total_xor ^= value;
}

pub fn datum_codes(
    ssid: &[u8],
    bssid: &[u8; 6],
    password: &[u8],
    ip: &[u8; 4],
) -> Result<Vec<[u8; 6]>, String> {
    let total_len = 5 + ip.len() + password.len() + ssid.len();
    // DataCode 的序列号上限是 127；SSID+密码过长时 Esptouch 本身也放不下。
    if total_len > 127 {
        return Err("SSID/密码太长（Esptouch 序列号上限 127）".to_string());
    }
    let pwd_len = password.len();
    let ssid_crc = crc8(ssid);
    let bssid_crc = crc8(bssid);

    let mut codes: Vec<[u8; 6]> = Vec::new();
    let mut total_xor: u8 = 0;

    push(&mut codes, &mut total_xor, total_len as u8, 0);
    push(&mut codes, &mut total_xor, pwd_len as u8, 1);
    push(&mut codes, &mut total_xor, ssid_crc, 2);
    push(&mut codes, &mut total_xor, bssid_crc, 3);

    for (i, &byte) in ip.iter().enumerate() {
        push(&mut codes, &mut total_xor, byte, 5 + i as u8);
    }
    for (i, &byte) in password.iter().enumerate() {
        push(
            &mut codes,
            &mut total_xor,
            byte,
            5 + ip.len() as u8 + i as u8,
        );
    }
    for (i, &byte) in ssid.iter().enumerate() {
        push(
            &mut codes,
            &mut total_xor,
            byte,
            5 + ip.len() as u8 + password.len() as u8 + i as u8,
        );
    }

    codes.insert(4, data_code(total_xor, 4));

    let mut insert_at = 5;
    for (i, &byte) in bssid.iter().enumerate() {
        let index = total_len + i;
        if index > 127 {
            return Err("SSID/密码太长，BSSID 序列号超过 127".to_string());
        }
        let code = data_code(byte, index as u8);
        if insert_at >= codes.len() {
            codes.push(code);
        } else {
            codes.insert(insert_at, code);
        }
        insert_at += 4;
    }

    Ok(codes)
}

fn parse_bssid(value: &str) -> Result<[u8; 6], String> {
    let parts: Vec<&str> = value.split([':', '-']).collect();
    if parts.len() != 6 {
        return Err("BSSID 格式应为 AA:BB:CC:DD:EE:FF".to_string());
    }
    let mut out = [0u8; 6];
    for (i, part) in parts.iter().enumerate() {
        out[i] = u8::from_str_radix(part, 16)
            .map_err(|_| format!("BSSID 段不是十六进制: {}", part))?;
    }
    Ok(out)
}

pub fn build_packets(
    ssid: &str,
    bssid: &str,
    password: &str,
    local_ip: &str,
) -> Result<(Vec<Vec<u8>>, Vec<Vec<u8>>), String> {
    let bssid_bytes = parse_bssid(bssid)?;
    let ip: Ipv4Addr = local_ip
        .parse()
        .map_err(|_| format!("本机 IP 格式错误: {}", local_ip))?;
    let codes = datum_codes(
        ssid.as_bytes(),
        &bssid_bytes,
        password.as_bytes(),
        &ip.octets(),
    )?;

    let guide = [515usize, 514, 513, 512]
        .iter()
        .map(|&len| vec![b'1'; len])
        .collect();

    let mut data: Vec<Vec<u8>> = Vec::new();
    for code in codes {
        for pair in code.chunks(2) {
            let length = ((pair[0] as usize) << 8) | pair[1] as usize;
            data.push(vec![b'1'; length + 40]);
        }
    }
    Ok((guide, data))
}

#[cfg(test)]
mod tests {
    use super::*;
    use sha2::{Digest, Sha256};

    #[test]
    fn matches_java_reference_packets() {
        let (guide, data) =
            build_packets("TestWiFi", "AA:BB:CC:DD:EE:FF", "12345678", "192.168.1.100")
                .expect("packets");
        let lengths: Vec<usize> = guide.iter().map(Vec::len).collect();
        assert_eq!(lengths, vec![515, 514, 513, 512]);
        assert_eq!(data.len(), 93);
        let mut hasher = Sha256::new();
        for packet in guide.iter().chain(data.iter()) {
            hasher.update(packet);
        }
        let digest = format!("{:x}", hasher.finalize());
        assert_eq!(
            digest,
            "40d5fbf10fb9c071606eae308080ed56d10be0c215872a3f596641f1a2e30988"
        );
    }
}
