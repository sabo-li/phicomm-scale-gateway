//! 从历史 records.jsonl 里提取原始 6 通道阻抗，按“5 段 + 双脚”解释。
//!
//! 用法：
//!   cargo run --release --example segmental -- data/records.jsonl
//!
//! 依据：
//! - S7 协议第 6 路（下标 5）是双脚通道，当前全身公式用的就是它；
//! - 官方 App 的分段字段顺序是 la / ra / tr / ll / rl；
//! - 实测里手没握好时前 5 路会一起掉到 131~132，第 6 路仍然正常。
//!
//! 因此这里假设 6 路顺序为：
//!   left_arm, right_arm, trunk, left_leg, right_leg, feet
//!
//! 注意：
//! - 顺序尚未用官方分段报告逐项验证，只能作为实验；
//! - 只输出阻抗，不输出分段体脂/肌肉；
//! - 9 通道 CS1258 固件的 z1~z5 公式不能直接套到这份 6 通道协议。

use std::env;
use std::fs::File;
use std::io::{BufRead, BufReader};

use phicomm_scale_gateway::proto;
use serde_json::Value;

fn hex_decode(text: &str) -> Option<Vec<u8>> {
    let cleaned: String = text.chars().filter(|c| !c.is_whitespace()).collect();
    if cleaned.len() % 2 != 0 {
        return None;
    }
    let mut out = Vec::with_capacity(cleaned.len() / 2);
    let bytes = cleaned.as_bytes();
    for i in (0..bytes.len()).step_by(2) {
        let hi = (bytes[i] as char).to_digit(16)?;
        let lo = (bytes[i + 1] as char).to_digit(16)?;
        out.push(((hi << 4) | lo) as u8);
    }
    Some(out)
}

fn valid(ohm: f64) -> bool {
    let min = proto::IMPEDANCE_MIN as f64 / 10.0;
    let max = proto::IMPEDANCE_MAX as f64 / 10.0;
    ohm >= min && ohm <= max
}

fn diff_pct(a: f64, b: f64) -> f64 {
    let avg = (a + b) / 2.0;
    if avg <= 0.0 {
        0.0
    } else {
        (a - b).abs() / avg * 100.0
    }
}

fn main() {
    let path = env::args().nth(1).unwrap_or_else(|| "data/records.jsonl".to_string());
    let file = match File::open(&path) {
        Ok(file) => file,
        Err(err) => {
            eprintln!("打开 {} 失败: {}", path, err);
            std::process::exit(1);
        }
    };

    println!("id,time,weight_kg,layout,contact,left_arm,right_arm,trunk,left_leg,right_leg,feet,arm_diff_pct,leg_diff_pct");
    let mut count = 0usize;
    for line in BufReader::new(file).lines() {
        let line = match line {
            Ok(line) => line,
            Err(_) => continue,
        };
        if line.trim().is_empty() {
            continue;
        }
        let value: Value = match serde_json::from_str(&line) {
            Ok(value) => value,
            Err(_) => continue,
        };
        let raw_hex = match value.get("raw_hex").and_then(Value::as_str) {
            Some(text) if !text.is_empty() => text,
            _ => continue,
        };
        let raw = match hex_decode(raw_hex) {
            Some(raw) => raw,
            None => continue,
        };
        let plain = proto::xor(&raw);
        if !proto::is_frame(&plain) {
            continue;
        }
        let cmd = proto::cmd_of(&plain);
        let (imps, layout) = proto::parse_impedances(&plain, cmd);
        if imps.len() < 6 {
            continue;
        }
        let ohm: Vec<f64> = imps.iter().map(|v| *v as f64 / 10.0).collect();
        if ohm.iter().all(|v| *v <= 0.0) {
            continue;
        }

        let segments_valid = ohm[0..5].iter().all(|v| valid(*v));
        let feet_valid = valid(ohm[5]);
        let contact = if segments_valid && feet_valid {
            "ok"
        } else if !segments_valid && feet_valid {
            "feet_only"
        } else {
            "bad"
        };

        let id = value.get("id").and_then(Value::as_u64).unwrap_or(0);
        let time = value.get("measured_at").and_then(Value::as_str).unwrap_or("");
        let weight = value.get("weight_kg").and_then(Value::as_f64).unwrap_or(0.0);

        println!(
            "{},{},{:.2},{},{},{:.1},{:.1},{:.1},{:.1},{:.1},{:.1},{:.1},{:.1}",
            id, time, weight, layout, contact,
            ohm[0], ohm[1], ohm[2], ohm[3], ohm[4], ohm[5],
            diff_pct(ohm[0], ohm[1]), diff_pct(ohm[3], ohm[4])
        );
        count += 1;
    }

    eprintln!("processed {} records with impedance", count);
}
