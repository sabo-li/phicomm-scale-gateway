//! 体成分计算（芯海 50kHz 公式，双脚通道）。
//!
//! 公式来源：Elliont/feixun_s7_web（MIT），反汇编 + 实机采样整理。
//! 输入：体重 kg、身高 cm、年龄、性别、双脚阻抗（整数欧姆）。
//! 输出为估算值，不能作为医疗依据。

use serde_json::{json, Map, Value};

fn clamp(value: f64, low: f64, high: f64) -> f64 {
    value.max(low).min(high)
}

fn round1(value: f64) -> f64 {
    (value * 10.0).round() / 10.0
}

fn round2(value: f64) -> f64 {
    (value * 100.0).round() / 100.0
}

fn round_half(value: f64) -> f64 {
    let base = value.trunc();
    if value - base >= 0.5 {
        base + 0.5
    } else {
        base
    }
}

fn z_index(r: i32, weight: f64) -> i32 {
    ((10.0 * r as f64 - 1000.0 - 4.0 * weight) / 6.0) as i32
}

fn fat_grade(bfr: f64, male: bool) -> &'static str {
    if male {
        if bfr < 10.0 {
            "偏低"
        } else if bfr < 20.0 {
            "正常"
        } else if bfr < 25.0 {
            "偏高"
        } else {
            "肥胖"
        }
    } else if bfr < 20.0 {
        "偏低"
    } else if bfr < 30.0 {
        "正常"
    } else if bfr < 35.0 {
        "偏高"
    } else {
        "肥胖"
    }
}

fn body_score(bfr: f64, vfr: f64, smm: f64, weight: f64, male: bool, bmi: f64) -> i64 {
    let ideal = if male { 18.0 } else { 26.0 };
    let mut score = 100.0;
    score -= (bfr - ideal).max(0.0) * 2.2;
    score -= (ideal - bfr).max(0.0) * 1.5;
    score -= (vfr - 9.0).max(0.0) * 0.8;
    score -= (bmi - 22.0).abs() * 0.8;
    score -= ((smm / weight) - 0.40).abs() * 20.0;
    clamp(score.round(), 40.0, 98.0) as i64
}

fn body_type(bfr: f64, smm: f64, weight: f64, male: bool) -> &'static str {
    let fat_hi = bfr >= if male { 25.0 } else { 32.0 };
    let fat_lo = bfr <= if male { 10.0 } else { 20.0 };
    let mus_hi = smm / weight >= 0.42;
    let mus_lo = smm / weight <= 0.34;
    if fat_hi && mus_hi {
        "脂肪肌肉型"
    } else if fat_hi && mus_lo {
        "缺乏运动型"
    } else if fat_hi {
        "肥胖脂肪型"
    } else if fat_lo && mus_hi {
        "偏瘦肌肉型"
    } else if mus_hi {
        "标准肌肉型"
    } else if fat_lo {
        "偏瘦"
    } else {
        "标准"
    }
}

pub fn compute(weight_kg: f64, height_cm: f64, age: i64, male: bool,
               impedance_ohm: f64) -> Value {
    if weight_kg <= 0.0 || height_cm <= 0.0 || age <= 0 {
        return json!({});
    }

    let w = weight_kg;
    let h = height_cm;
    let a = age as f64;
    let bmi = w / ((h / 100.0) * (h / 100.0));
    let mut ideal = if male { 0.7 * (h - 80.0) } else { 0.6 * (h - 70.0) };
    if ideal <= 0.0 {
        ideal = 1.0;
    }

    let mut map = Map::new();
    map.insert("bmi".into(), json!(round1(bmi)));
    map.insert("ideal_weight_kg".into(), json!(round1(ideal)));
    map.insert("obesity_degree".into(), json!(round1((w - ideal) / ideal * 100.0)));
    map.insert("has_body_fat".into(), json!(false));

    let r = impedance_ohm.round() as i32;
    if r <= 0 {
        return Value::Object(map);
    }

    let z = z_index(r, w);

    let fm = if male {
        0.6216 * w - 0.3315 * h + 0.0183 * a + 0.0085 * z as f64 + 22.554
    } else {
        0.7509 * w - 0.3332 * h + 0.0196 * a + 0.0072 * z as f64 + 22.7193
    };
    let bfr = clamp(fm / w * 100.0, 5.0, 45.0);
    let fat_mass = w * bfr / 100.0;
    let lbm = w - fat_mass;

    let bmr = if male {
        13.1523 * w + 7.5037 * h - 4.3376 * a - 0.3486 * z as f64 - 311.775
    } else {
        9.9474 * w + 7.5432 * h - 3.4382 * a - 0.3090 * z as f64 - 288.282
    };

    let smm_raw = 0.1745 * w + 0.2573 * h - 0.0161 * a - 0.0170 * z as f64;
    let smm = clamp(smm_raw - if male { 17.7896 } else { 20.2165 }, 20.0, 60.0);

    let tf = if male {
        0.3758 * w + 0.0939 * h - 0.0032 * a - 0.006925 * z as f64 + 0.096999
    } else {
        0.2973 * w + 0.0877 * h + 0.0128 * a - 0.006030 * z as f64 + 0.517502
    };
    let tfr = tf / w * 100.0;

    let mut slm = if male {
        0.3894 * w + 0.2867 * h - 0.0408 * a - 0.01235 * z as f64 - 15.7665
    } else {
        0.1934 * w + 0.3186 * h - 0.0206 * a - 0.01320 * z as f64 - 16.4556
    };
    if bfr >= 45.0 {
        slm = lbm - 4.0;
    } else if bfr <= 5.0 {
        slm = 0.95 * w - 1.0;
    }
    let slm_hi = 70.0_f64.min((lbm - 1.0).max(20.0));
    slm = clamp(slm, 20.0, slm_hi);

    let protein = (slm - tf).max(0.0);
    let bone = clamp(lbm - slm, 1.0, 4.0);
    let inf = if z > 0 {
        tf - 0.06 * w - 0.07 * h * h / (z as f64) - 3.69
    } else {
        0.0
    };

    let vfr_raw = if male {
        0.42 * w - 0.2675 * h + 0.1462 * a + 0.0123 * z as f64 + 13.9871
    } else {
        0.2628 * w - 0.1651 * h + 0.0649 * a + 0.0024 * z as f64 + 12.3445
    };
    let vfr = clamp(round_half(vfr_raw), 1.0, 59.0);

    let ba = if male {
        0.9161 * w - 0.7471 * h + 0.4184 * a + 0.0517 * z as f64 + 54.2267
    } else {
        1.5784 * w - 1.1165 * h + 0.4615 * a + 0.0415 * z as f64 + 83.2548
    };
    let body_age = clamp(ba.round(), 18.0, 80.0) as i64;

    map.insert("has_body_fat".into(), json!(true));
    map.insert("impedance_used_ohm".into(), json!(r));
    map.insert("z_index".into(), json!(z));
    map.insert("body_fat_percent".into(), json!(round1(bfr)));
    map.insert("fat_mass_kg".into(), json!(round2(fat_mass)));
    map.insert("lbm_kg".into(), json!(round2(lbm)));
    map.insert("muscle_kg".into(), json!(round2(slm)));
    map.insert("muscle_percent".into(), json!(round1(slm / w * 100.0)));
    map.insert("skeletal_muscle_kg".into(), json!(round2(smm)));
    map.insert("bone_kg".into(), json!(round2(bone)));
    map.insert("water_percent".into(), json!(round1(tfr)));
    map.insert("water_kg".into(), json!(round2(tf)));
    map.insert("protein_kg".into(), json!(round2(protein)));
    map.insert("protein_percent".into(), json!(round1(protein / w * 100.0)));
    map.insert("bmr_kcal".into(), json!(bmr.round() as i64));
    map.insert("visceral_fat".into(), json!(round1(inf)));
    map.insert("visceral_level".into(), json!(vfr));
    map.insert("metabolic_age".into(), json!(body_age));
    map.insert(
        "body_score".into(),
        json!(body_score(bfr, vfr, smm, w, male, bmi)),
    );
    map.insert("body_type".into(), json!(body_type(bfr, smm, w, male)));
    map.insert("fat_grade".into(), json!(fat_grade(bfr, male)));

    Value::Object(map)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn computes_reasonable_values() {
        let v = compute(70.0, 175.0, 30, true, 500.0);
        let fat = v.get("body_fat_percent").unwrap().as_f64().unwrap();
        assert!((5.0..45.0).contains(&fat), "fat={}", fat);
        assert!(v.get("has_body_fat").unwrap().as_bool().unwrap());
    }

    #[test]
    fn no_impedance_only_bmi() {
        let v = compute(70.0, 170.0, 30, true, 0.0);
        assert_eq!(v.get("has_body_fat").unwrap().as_bool(), Some(false));
        assert!(v.get("body_fat_percent").is_none());
    }
}
