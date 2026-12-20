//! 开发用 seed：往本地网关灌演示数据，方便调网页/小程序。
//!
//! 这是 example，不是发布二进制：
//!   cargo run --example seed
//!   cargo run --example seed -- --weight 72.5 --days 14
//!
//! cargo build --release 不会构建 examples/，所以正式产物里没有它。

use std::io::{Read, Write};
use std::net::TcpStream;
use std::time::Duration;

use chrono::{Datelike, Duration as ChronoDuration, Local, NaiveDateTime, Timelike};
use phicomm_scale_gateway::proto;

const PRODUCT: [u8; 8] = [0, 0, 0, 1, 0, 0, 0, 1];

struct Args {
    host: String,
    port: u16,
    weight: f64,
    days: i64,
    history: bool,
    mac: String,
}

fn parse_args() -> Args {
    let mut args = Args {
        host: "127.0.0.1".to_string(),
        port: 30101,
        weight: 70.0,
        days: 12,
        history: true,
        mac: "A0:B1:C2:D3:E4:F5".to_string(),
    };
    let mut iter = std::env::args().skip(1);
    while let Some(arg) = iter.next() {
        match arg.as_str() {
            "--host" => args.host = iter.next().unwrap_or(args.host),
            "--port" => {
                args.port = iter
                    .next()
                    .and_then(|value| value.parse().ok())
                    .unwrap_or(args.port)
            }
            "--weight" => {
                args.weight = iter
                    .next()
                    .and_then(|value| value.parse().ok())
                    .unwrap_or(args.weight)
            }
            "--days" => {
                args.days = iter
                    .next()
                    .and_then(|value| value.parse().ok())
                    .unwrap_or(args.days)
            }
            "--no-history" => args.history = false,
            "--mac" => args.mac = iter.next().unwrap_or(args.mac),
            "--help" | "-h" => {
                println!(
                    "seed (dev only)\n\n  --host 127.0.0.1\n  --port 30101\n  --weight 70\n  --days 12\n  --no-history\n  --mac A0:B1:C2:D3:E4:F5"
                );
                std::process::exit(0);
            }
            other => eprintln!("忽略参数: {}", other),
        }
    }
    args
}

fn mac_bytes(mac: &str) -> [u8; 6] {
    let parts: Vec<&str> = mac.split(':').collect();
    let mut out = [0u8; 6];
    for (i, part) in parts.iter().take(6).enumerate() {
        out[i] = u8::from_str_radix(part, 16).unwrap_or(0);
    }
    out
}

fn base_frame(cmd: u16, length: usize, mac: &str) -> Vec<u8> {
    let mut p = vec![0u8; length];
    p[0..4].copy_from_slice(&[0x55, 0xAA, 0x00, length as u8]);
    p[4..12].copy_from_slice(&PRODUCT);
    p[12..18].copy_from_slice(&mac_bytes(mac));
    p[18..24].fill(0xFF);
    p[26] = (cmd >> 8) as u8;
    p[27] = (cmd & 0xFF) as u8;
    proto::seal(&p)
}

fn report_frame(weight_centi: u16, imps: &[u16; 6], mac: &str) -> Vec<u8> {
    let mut p = vec![0u8; 64];
    p[0..4].copy_from_slice(&[0x55, 0xAA, 0x00, 64]);
    p[4..12].copy_from_slice(&PRODUCT);
    p[12..18].copy_from_slice(&mac_bytes(mac));
    p[18..24].fill(0xFF);
    p[26] = 0x80;
    p[27] = 0x62;
    p[43] = (weight_centi >> 8) as u8;
    p[44] = (weight_centi & 0xFF) as u8;
    p[45] = 1;
    for (i, value) in imps.iter().enumerate() {
        p[46 + i * 2] = (value >> 8) as u8;
        p[47 + i * 2] = (value & 0xFF) as u8;
    }
    proto::seal(&p)
}

fn history_frame(when: NaiveDateTime, weight_centi: u16, imps: &[u16; 6],
                 mac: &str) -> Vec<u8> {
    let mut p = vec![0u8; 64];
    p[0..4].copy_from_slice(&[0x55, 0xAA, 0x00, 64]);
    p[4..12].copy_from_slice(&PRODUCT);
    p[12..18].copy_from_slice(&mac_bytes(mac));
    p[18..24].fill(0xFF);
    p[26] = 0x80;
    p[27] = 0x90;
    p[30] = (when.year() % 100) as u8;
    p[31] = when.month() as u8;
    p[32] = when.day() as u8;
    p[33] = when.hour() as u8;
    p[34] = when.minute() as u8;
    p[35] = when.second() as u8;
    p[37] = (weight_centi >> 8) as u8;
    p[38] = (weight_centi & 0xFF) as u8;
    p[39] = 1;
    for (i, value) in imps.iter().enumerate() {
        p[40 + i * 2] = (value >> 8) as u8;
        p[41 + i * 2] = (value & 0xFF) as u8;
    }
    proto::seal(&p)
}

fn send_and_ack(stream: &mut TcpStream, frame: &[u8], ack_len: usize) -> bool {
    if stream.write_all(frame).is_err() {
        return false;
    }
    let mut ack = vec![0u8; ack_len];
    stream.read_exact(&mut ack).is_ok()
}

fn main() {
    let args = parse_args();
    let addr = format!("{}:{}", args.host, args.port);
    let mut stream = match TcpStream::connect(&addr) {
        Ok(stream) => stream,
        Err(err) => {
            eprintln!("连接网关失败: {}", err);
            eprintln!("请先启动: ./target/release/phicomm-scale-gateway --data-dir ./data --web-dir web");
            std::process::exit(1);
        }
    };
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));

    if !send_and_ack(&mut stream, &base_frame(0x8000, 48, &args.mac), 48) {
        eprintln!("登录没有收到 ACK");
        std::process::exit(1);
    }
    println!("登录 ok");

    let now = Local::now()
        .naive_local()
        .with_nanosecond(0)
        .unwrap_or_else(|| Local::now().naive_local());

    if args.history {
        for i in (1..=args.days).rev() {
            let when = now - ChronoDuration::days(i);
            let weight = args.weight + i as f64 * 0.12;
            let imps = [5000 + i as u16 * 20; 6];
            let frame = history_frame(when, (weight * 100.0).round() as u16, &imps, &args.mac);
            if !send_and_ack(&mut stream, &frame, 64) {
                eprintln!("历史帧没有收到 ACK");
                std::process::exit(1);
            }
            println!("历史 {} {:.2} kg", when.format("%m-%d %H:%M"), weight);
        }
    }

    let current = (args.weight * 100.0).round() as u16;
    if !send_and_ack(&mut stream, &report_frame(current, &[5000; 6], &args.mac), 64) {
        eprintln!("当前帧没有收到 ACK");
        std::process::exit(1);
    }
    if !send_and_ack(&mut stream, &base_frame(0x8052, 32, &args.mac), 32) {
        eprintln!("心跳没有收到 ACK");
        std::process::exit(1);
    }
    println!("当前 {:.2} kg", args.weight);
    println!();
    println!("完成。打开 http://<网关IP>:8088/app/ 查看。");
}
