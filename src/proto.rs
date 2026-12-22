//! 斐讯 S7 协议编解码（TCP 30101）。
//!
//! 明文帧：
//!   55 AA 00 LEN | 产品码8 | 源MAC6 | 目标MAC6 | 00 00 | CMD2 | payload | 00 00 | CRC16
//! 整帧 XOR 0x55；CRC16/MODBUS 覆盖 [2, LEN-4)，大端。
//!
//! 参考：Elliont/feixun_s7_web（MIT）、custard-pi/phicomm-s7d。

use chrono::{DateTime, Datelike, Duration, Local, NaiveDate, NaiveDateTime, Timelike};

pub const XOR_KEY: u8 = 0x55;
pub const MIN_FRAME: usize = 32;

pub const CMD_LOGIN: u16 = 0x8000;
pub const CMD_LOGIN_ACK: u16 = 0xC000;
pub const CMD_REPORT: u16 = 0x8062;
pub const CMD_REPORT_ACK: u16 = 0xC062;
pub const CMD_RECORD: u16 = 0x8090;
pub const CMD_RECORD_ACK: u16 = 0xC090;
pub const CMD_PING: u16 = 0x8052;
pub const CMD_PING_ACK: u16 = 0xC052;

pub const IMPEDANCE_MIN: u16 = 1500;
pub const IMPEDANCE_MAX: u16 = 30000;
pub const FOOT_CHANNEL_INDEX: usize = 5;
pub const WEIGHT_MIN_CENTI: u16 = 200;
pub const WEIGHT_MAX_CENTI: u16 = 30000;

#[derive(Debug, Clone)]
pub struct Record {
    pub cmd: u16,
    pub mac: String,
    pub weight_kg: f64,
    pub weight_centi: u16,
    pub data_type: u8,
    pub impedances: Vec<u16>,
    pub impedance_layout: &'static str,
    pub measured_at: NaiveDateTime,
    pub source: String,
}

pub fn xor(data: &[u8]) -> Vec<u8> {
    data.iter().map(|b| b ^ XOR_KEY).collect()
}

pub fn crc16_modbus(data: &[u8]) -> u16 {
    let mut crc: u16 = 0xFFFF;
    for &byte in data {
        crc ^= byte as u16;
        for _ in 0..8 {
            if crc & 1 != 0 {
                crc = (crc >> 1) ^ 0xA001;
            } else {
                crc >>= 1;
            }
        }
    }
    crc
}

pub fn is_frame(plain: &[u8]) -> bool {
    plain.len() >= MIN_FRAME
        && plain[0] == 0x55
        && plain[1] == 0xAA
        && plain[2] == 0x00
        && (plain[3] as usize) >= MIN_FRAME
        && (plain[3] as usize) <= plain.len()
}

pub fn frame_is_valid(plain: &[u8]) -> bool {
    let length = plain[3] as usize;
    if length < MIN_FRAME || plain.len() < length {
        return false;
    }
    let want = ((plain[length - 2] as u16) << 8) | plain[length - 1] as u16;
    crc16_modbus(&plain[2..length - 4]) == want
}

pub fn cmd_of(plain: &[u8]) -> u16 {
    ((plain[26] as u16) << 8) | plain[27] as u16
}

pub fn mac_of(plain: &[u8]) -> String {
    plain[12..18]
        .iter()
        .map(|b| format!("{:02X}", b))
        .collect::<Vec<_>>()
        .join(":")
}

pub fn peek_frame_length(buf: &[u8]) -> Option<usize> {
    if buf.len() < 4 {
        return None;
    }
    let p0 = buf[0] ^ XOR_KEY;
    let p1 = buf[1] ^ XOR_KEY;
    let p2 = buf[2] ^ XOR_KEY;
    let length = (buf[3] ^ XOR_KEY) as usize;
    if p0 == 0x55 && p1 == 0xAA && p2 == 0x00 && length >= MIN_FRAME {
        Some(length)
    } else {
        None
    }
}

const SYNC_HEAD: [u8; 3] = [0x55 ^ XOR_KEY, 0xAA ^ XOR_KEY, 0x00 ^ XOR_KEY];

pub fn resync_skip(buf: &[u8]) -> usize {
    if buf.len() >= 3 {
        for i in 1..=(buf.len() - 3) {
            if buf[i..i + 3] == SYNC_HEAD {
                return i;
            }
        }
    }
    buf.len().saturating_sub(2)
}

pub fn seal(plain: &[u8]) -> Vec<u8> {
    let mut out = plain.to_vec();
    let length = out.len();
    if length < 8 {
        return xor(&out);
    }
    let crc = crc16_modbus(&out[2..length - 4]);
    out[length - 4] = 0;
    out[length - 3] = 0;
    out[length - 2] = (crc >> 8) as u8;
    out[length - 1] = (crc & 0xFF) as u8;
    xor(&out)
}

pub fn time_bytes(now: &DateTime<Local>) -> [u8; 7] {
    [
        (now.year() % 100) as u8,
        now.month() as u8,
        now.day() as u8,
        now.hour() as u8,
        now.minute() as u8,
        now.second() as u8,
        now.weekday().num_days_from_sunday() as u8,
    ]
}

pub fn build_login_ack(request: &[u8], now: &DateTime<Local>) -> Vec<u8> {
    if request.len() < 32 {
        return Vec::new();
    }
    let req = xor(request);
    let mut p = vec![0u8; 48];
    p[0..4].copy_from_slice(&[0x55, 0xAA, 0x00, 48]);
    p[4..12].copy_from_slice(&req[4..12]);
    p[12..18].fill(0xFF);
    p[18..24].copy_from_slice(&req[12..18]);
    p[26] = 0xC0;
    p[27] = 0x00;
    p[28..35].copy_from_slice(&time_bytes(now));
    p[35..39].copy_from_slice(&req[28..32]);
    if req.len() > 32 {
        p[39] = req[32];
    }
    seal(&p)
}

pub fn build_time_ack(request: &[u8], cmd: u16, length: usize,
                      now: &DateTime<Local>) -> Vec<u8> {
    if request.len() < 24 || length < 32 {
        return Vec::new();
    }
    let req = xor(request);
    let mut p = vec![0u8; length];
    p[0..4].copy_from_slice(&[0x55, 0xAA, 0x00, length as u8]);
    p[4..12].copy_from_slice(&req[4..12]);
    p[12..18].fill(0xFF);
    p[18..24].copy_from_slice(&req[12..18]);
    p[26] = (cmd >> 8) as u8;
    p[27] = (cmd & 0xFF) as u8;
    if length >= 39 {
        p[28..35].copy_from_slice(&time_bytes(now));
    }
    seal(&p)
}

// 备选回包：phicomm-s7d（Go）的字段顺序。
pub fn build_login_ack_go(request: &[u8], now: &DateTime<Local>) -> Vec<u8> {
    if request.len() < 32 {
        return Vec::new();
    }
    let req = xor(request);
    let mut p = vec![0u8; 48];
    p[0..4].copy_from_slice(&[0x55, 0xAA, 0x00, 48]);
    p[4..12].copy_from_slice(&req[4..12]);
    p[12..18].copy_from_slice(&req[18..24]);
    p[18..24].copy_from_slice(&req[12..18]);
    p[24..26].copy_from_slice(&req[24..26]);
    p[26] = 0xC0;
    p[27] = 0x00;
    p[28..34].copy_from_slice(&time_bytes(now)[..6]);
    p[34..40].copy_from_slice(&[0x02, 0x00, 0x00, 0x00, 0x01, 0x55]);
    seal(&p)
}

pub fn build_time_ack_go(request: &[u8], cmd: u16, length: usize,
                         now: &DateTime<Local>) -> Vec<u8> {
    if request.len() < 24 || length < 32 {
        return Vec::new();
    }
    let req = xor(request);
    let mut p = vec![0u8; length];
    p[0..4].copy_from_slice(&[0x55, 0xAA, 0x00, length as u8]);
    p[4..12].copy_from_slice(&req[4..12]);
    p[12..18].copy_from_slice(&req[18..24]);
    p[18..24].copy_from_slice(&req[12..18]);
    p[24..26].copy_from_slice(&req[24..26]);
    p[26] = (cmd >> 8) as u8;
    p[27] = (cmd & 0xFF) as u8;
    if length >= 40 {
        p[28..34].copy_from_slice(&time_bytes(now)[..6]);
        p[34] = 0x02;
    }
    seal(&p)
}

fn be16(data: &[u8], off: usize) -> u16 {
    ((data[off] as u16) << 8) | data[off + 1] as u16
}

fn le16(data: &[u8], off: usize) -> u16 {
    (data[off] as u16) | ((data[off + 1] as u16) << 8)
}

fn is_plausible_impedance(v: u16) -> bool {
    (IMPEDANCE_MIN..=IMPEDANCE_MAX).contains(&v)
}

fn plausible(values: &[u16]) -> usize {
    values.iter().copied().filter(|&v| is_plausible_impedance(v)).count()
}

/// 斐讯 S7 固件对未测得阻抗（开路/仅双脚/纯称重）的通道会写入大端占位值
/// `1000 + 4 * weight_kg`（对应 z_index = 0，体重 < 125kg 时落在 1000..1500）。
fn expected_open_placeholder(plain: &[u8], cmd: u16) -> Option<u16> {
    let weight_off = if cmd == CMD_REPORT { 43 } else { 37 };
    if plain.len() < weight_off + 2 {
        return None;
    }
    let weight_centi = be16(plain, weight_off);
    if !(WEIGHT_MIN_CENTI..=WEIGHT_MAX_CENTI).contains(&weight_centi) {
        return None;
    }
    Some((1000u32 + (weight_centi as u32 * 4) / 100) as u16)
}

fn is_open_placeholder(v: u16, expected: Option<u16>) -> bool {
    v < IMPEDANCE_MIN && expected.is_some_and(|exp| v.abs_diff(exp) <= 20)
}

fn looks_like_be_open_or_feet_only(be: &[u16], expected: Option<u16>) -> bool {
    if be.len() < 6 {
        return false;
    }
    let all_explained = be
        .iter()
        .all(|&v| is_plausible_impedance(v) || is_open_placeholder(v, expected));
    let any_placeholder = be.iter().any(|&v| is_open_placeholder(v, expected));
    if all_explained && any_placeholder {
        return true;
    }
    let head = be[0];
    let uniform_head_placeholder =
        head > 0 && head < IMPEDANCE_MIN && be[0..5].iter().all(|&v| v == head);
    uniform_head_placeholder
        && (is_plausible_impedance(be[FOOT_CHANNEL_INDEX]) || be[FOOT_CHANNEL_INDEX] == head)
}

pub fn parse_impedances(plain: &[u8], cmd: u16) -> (Vec<u16>, &'static str) {
    let (be_off, le_off, be_name, le_name) = if cmd == CMD_REPORT {
        (46usize, 45usize, "be46", "le45")
    } else {
        (40usize, 40usize, "be40", "le40")
    };
    let min_len = be_off.max(le_off) + 12;
    if plain.len() < min_len {
        return (vec![0; 6], "short");
    }
    let be: Vec<u16> = (0..6).map(|i| be16(plain, be_off + i * 2)).collect();
    let le: Vec<u16> = (0..6).map(|i| le16(plain, le_off + i * 2)).collect();
    let expected = expected_open_placeholder(plain, cmd);
    let be_count = plausible(&be);
    let le_count = plausible(&le);
    let be_foot_ok = is_plausible_impedance(be[FOOT_CHANNEL_INDEX]);
    let le_foot_ok = is_plausible_impedance(le[FOOT_CHANNEL_INDEX]);

    if be_count >= 4
        || looks_like_be_open_or_feet_only(&be, expected)
        || (be_foot_ok && !le_foot_ok)
        || be_count >= le_count
    {
        (be, be_name)
    } else {
        (le, le_name)
    }
}

pub fn parse_record(plain: &[u8], now: NaiveDateTime) -> Option<Record> {
    let length = plain[3] as usize;
    let cmd = cmd_of(plain);
    let mac = mac_of(plain);

    if cmd == CMD_REPORT && length >= 62 {
        let weight = be16(plain, 43);
        if !(WEIGHT_MIN_CENTI..=WEIGHT_MAX_CENTI).contains(&weight) {
            return None;
        }
        let (impedances, layout) = parse_impedances(plain, cmd);
        return Some(Record {
            cmd,
            mac,
            weight_kg: (weight as f64) / 100.0,
            weight_centi: weight,
            data_type: plain[45],
            impedances,
            impedance_layout: layout,
            measured_at: now,
            source: "report".to_string(),
        });
    }

    if cmd == CMD_RECORD && length >= 60 {
        let year = 2000 + plain[30] as i32;
        let month = plain[31] as u32;
        let day = plain[32] as u32;
        let hour = plain[33] as u32;
        let minute = plain[34] as u32;
        let second = plain[35] as u32;
        let weight = be16(plain, 37);
        if !(WEIGHT_MIN_CENTI..=WEIGHT_MAX_CENTI).contains(&weight) {
            return None;
        }
        let candidate = NaiveDate::from_ymd_opt(year, month, day)
            .and_then(|d| d.and_hms_opt(hour, minute, second));
        let measured_at = match candidate {
            Some(dt)
                if dt.year() >= 2020 && dt <= now + Duration::days(1) =>
            {
                dt
            }
            _ => now,
        };
        let (impedances, layout) = parse_impedances(plain, cmd);
        return Some(Record {
            cmd,
            mac,
            weight_kg: (weight as f64) / 100.0,
            weight_centi: weight,
            data_type: plain[39],
            impedances,
            impedance_layout: layout,
            measured_at,
            source: "history".to_string(),
        });
    }

    None
}

pub fn body_impedance(record: &Record) -> f64 {
    match record.impedances.get(FOOT_CHANNEL_INDEX) {
        Some(&v) if (IMPEDANCE_MIN..=IMPEDANCE_MAX).contains(&v) => (v as f64) / 10.0,
        _ => 0.0,
    }
}

/// 电极接触质量判定（基于 6 通道阻抗）：
/// - `"ok"`: 双脚与手柄 5 段通道均有效；
/// - `"feet_only"`: 仅双脚通道有效（未握紧手柄）；
/// - `"none"`: 无有效阻抗（穿袜/穿鞋或仅称重）。
pub fn contact_quality(record: &Record) -> &'static str {
    let valid = |v: u16| (IMPEDANCE_MIN..=IMPEDANCE_MAX).contains(&v);
    let feet_ok = record
        .impedances
        .get(FOOT_CHANNEL_INDEX)
        .copied()
        .map(valid)
        .unwrap_or(false);
    if !feet_ok {
        return "none";
    }
    let hands_ok = record.impedances.len() >= 6
        && record.impedances[0..5].iter().copied().all(valid);
    if hands_ok {
        "ok"
    } else {
        "feet_only"
    }
}

pub fn now_local() -> DateTime<Local> {
    Local::now()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn crc_vectors() {
        assert_eq!(crc16_modbus(b"123456789"), 0x4B37);
    }

    #[test]
    fn login_ack_roundtrip() {
        let mut req = vec![0u8; 48];
        req[0..4].copy_from_slice(&[0x55, 0xAA, 0x00, 48]);
        req[12..18].copy_from_slice(&[1, 2, 3, 4, 5, 6]);
        req[26..28].copy_from_slice(&[0x80, 0x00]);
        let wire = seal(&req);
        let ack = build_login_ack(&wire, &Local::now());
        assert_eq!(ack.len(), 48);
        let plain = xor(&ack);
        assert_eq!(&plain[0..3], &[0x55, 0xAA, 0x00]);
        assert_eq!((plain[26], plain[27]), (0xC0, 0x00));
        assert_eq!(&plain[18..24], &[1, 2, 3, 4, 5, 6]);
    }

    #[test]
    fn contact_quality_detects_hands_and_feet() {
        let now = Local::now().naive_local();
        let make = |imps: Vec<u16>| Record {
            cmd: CMD_REPORT,
            mac: "AA:BB:CC:DD:EE:FF".to_string(),
            weight_kg: 70.0,
            weight_centi: 7000,
            data_type: 1,
            impedances: imps,
            impedance_layout: "be46",
            measured_at: now,
            source: "report".to_string(),
        };
        assert_eq!(contact_quality(&make(vec![5000; 6])), "ok");
        assert_eq!(
            contact_quality(&make(vec![1316, 1316, 1316, 1316, 1316, 5120])),
            "feet_only"
        );
        assert_eq!(contact_quality(&make(vec![0; 6])), "none");
    }

    fn build_record_frame(weight_centi: u16, data_type: u8, imp_bytes: [u8; 12]) -> Vec<u8> {
        let mut p = vec![0u8; 64];
        p[0..4].copy_from_slice(&[0x55, 0xAA, 0x00, 64]);
        p[12..18].copy_from_slice(&[0xAA, 0xBB, 0xCC, 0x11, 0x22, 0x33]);
        p[26..28].copy_from_slice(&CMD_RECORD.to_be_bytes());
        p[30..36].copy_from_slice(&[24, 6, 1, 8, 30, 13]);
        p[37..39].copy_from_slice(&weight_centi.to_be_bytes());
        p[39] = data_type;
        p[40..52].copy_from_slice(&imp_bytes);
        xor(&seal(&p))
    }

    fn encode_be(values: [u16; 6]) -> [u8; 12] {
        let mut out = [0u8; 12];
        for (i, v) in values.into_iter().enumerate() {
            out[i * 2..i * 2 + 2].copy_from_slice(&v.to_be_bytes());
        }
        out
    }

    fn encode_le(values: [u16; 6]) -> [u8; 12] {
        let mut out = [0u8; 12];
        for (i, v) in values.into_iter().enumerate() {
            out[i * 2..i * 2 + 2].copy_from_slice(&v.to_le_bytes());
        }
        out
    }

    #[test]
    fn record_feet_only_preserves_be_foot_impedance() {
        let expected_dt = NaiveDate::from_ymd_opt(2024, 6, 1)
            .unwrap()
            .and_hms_opt(8, 30, 13)
            .unwrap();
        let now = NaiveDate::from_ymd_opt(2024, 6, 2)
            .unwrap()
            .and_hms_opt(8, 30, 0)
            .unwrap();
        let plain = build_record_frame(
            8015,
            6,
            encode_be([1320, 1320, 1320, 1320, 1320, 4315]),
        );
        assert!(frame_is_valid(&plain));
        let record = parse_record(&plain, now).unwrap();
        assert_eq!(record.impedance_layout, "be40");
        assert_eq!(record.impedances, vec![1320, 1320, 1320, 1320, 1320, 4315]);
        assert!((body_impedance(&record) - 431.5).abs() < 1e-9);
        assert_eq!(contact_quality(&record), "feet_only");
        assert_eq!(record.measured_at, expected_dt);
    }

    #[test]
    fn record_feet_only_even_when_le_foot_looks_plausible() {
        let now = NaiveDate::from_ymd_opt(2024, 6, 2)
            .unwrap()
            .and_hms_opt(8, 30, 0)
            .unwrap();
        let plain = build_record_frame(
            8040,
            6,
            encode_be([1321, 1321, 1321, 1321, 1321, 4177]),
        );
        assert!(frame_is_valid(&plain));
        let record = parse_record(&plain, now).unwrap();
        assert_eq!(record.impedance_layout, "be40");
        assert!((body_impedance(&record) - 417.7).abs() < 1e-9);
        assert_eq!(contact_quality(&record), "feet_only");
    }

    #[test]
    fn record_weight_only_does_not_fabricate_le_impedance() {
        let now = NaiveDate::from_ymd_opt(2024, 6, 2)
            .unwrap()
            .and_hms_opt(8, 30, 0)
            .unwrap();
        let plain = build_record_frame(8075, 0, encode_be([1322; 6]));
        assert!(frame_is_valid(&plain));
        let record = parse_record(&plain, now).unwrap();
        assert_eq!(record.impedance_layout, "be40");
        assert_eq!(body_impedance(&record), 0.0);
        assert_eq!(contact_quality(&record), "none");
    }

    #[test]
    fn record_full_le_fallback_still_works() {
        let now = NaiveDate::from_ymd_opt(2024, 6, 2)
            .unwrap()
            .and_hms_opt(8, 30, 0)
            .unwrap();
        let plain = build_record_frame(
            8000,
            8,
            encode_le([4990, 4850, 4340, 4600, 4490, 4315]),
        );
        assert!(frame_is_valid(&plain));
        let record = parse_record(&plain, now).unwrap();
        assert_eq!(record.impedance_layout, "le40");
        assert!((body_impedance(&record) - 431.5).abs() < 1e-9);
        assert_eq!(contact_quality(&record), "ok");
    }
}
