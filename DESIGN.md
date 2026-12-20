# Design System: 脂商秤 (Phicomm Scale Gateway · Spatial Glass)

> Unified cross-platform visual language & interaction specification for **Responsive Web (`web/`)**, **Built-in Gateway Dashboard (`src/dashboard.html`)**, **WeChat Mini Program (`miniprogram/`)**, and **Home Assistant Lovelace Card (`homeassistant/`)**.

---

## 1. Visual Theme & Dual Polarity

**脂商秤** adopts a clean, sculpted **Spatial Glass** aesthetic across every platform, **following the user's system theme (`auto`) by default** while supporting manual Light / Dark override:

- **Light Mode (Ceramic Pearl)**: Cool mist-pearl canvas (`#EDF2F9`) with translucent crystal-white glass cards (`rgba(255, 255, 255, 0.85)`), sapphire-cyan accent (`#0284C7` / `#0369A1`), and high-contrast obsidian ink (`#0B1324`, `>16:1`).
- **Dark Mode (Obsidian Glass)**: Deep midnight slate-navy canvas (`#050811`) with subtle cyan/emerald ambient orbs, translucent frosted glass panels (`rgba(13, 21, 38, 0.78)`) with directional specular rims, luminous cyan accent (`#22D3EE` / `#0891B2`), and crisp off-white ink (`#F8FAFC`, `>16:1`).

---

## 2. Typography & Clinical Unit Invariants

- **Display Numerals**: `Outfit` → `"DIN Alternate"` → `"PingFang SC"` → `"Noto Sans SC"` → `sans-serif`, always `font-variant-numeric: tabular-nums`.
- **UI & Chinese Copy**: `Plus Jakarta Sans` → `"PingFang SC"` → `"HarmonyOS Sans SC"` → `"Noto Sans SC"` → `"Microsoft YaHei"` → `sans-serif`.
- **Unified Chinese Units**:
  - Primary Weight & Ideal Weight toggle between **`公斤`** (2 decimals for weight, 1 decimal for ideal weight) and **`斤`** (1 decimal).
  - Body-composition mass metrics (**肌肉量**, **骨骼肌量**, **骨量**, **脂肪量**, **去脂体重**, **水分量**, **蛋白质量**) stay strictly in **`公斤`** (never scaled to `斤`).
  - Ideal weight uses auto-computed **`ideal_weight_kg`** (`±10%` standard interval); `target_weight_kg` is permanently removed.
- **Plain, Human-Friendly Copy**:
  - Never expose raw hardware impedance (`Ω`) or internal AC frequency (`50kHz`) to everyday users. Weight-only measurements degrade cleanly to **`仅测体重`**.
  - Never use fabricated pseudoscience terms (such as `"光谱"` for reference ranges). Use clear, standard labels (`参考区间`, `核心指标`, `全部身体指标`).
  - Developer Demo Mode stays hidden from normal users (unlocked only via `?demo=1` or tapping the About brand/title 5 times).

---

## 3. Signature Components

1. **Orbital Score Ring (Canvas 2D / SVG)**:
   - 60-tick rotating bezel + dual-gradient score arc (`#22D3EE` → `#34D399`) + gentle harmonic pulse when body fat is measured; cleanly degrades to a dashed amber ring labeled **`仅测体重`** when body fat data is absent.
2. **Weight Hero + Ideal-Weight Corridor**:
   - Directional spring animations when stepping previous/next records (`‹` / `›` or swipe).
   - `-10% ~ +10%` ideal-weight standard interval track with center equilibrium tick and indicator dot.
3. **Core Bento + 15-Segment Visceral Array + Tissue Composition Bar**:
   - 4 core metrics (`体脂率`, `BMI`, `肌肉量`, `内脏脂肪`) with category icon badges and 15-segment visceral bar (`1–59` scale with `+N` overflow).
   - 4-segment stacked tissue composition bar (`水分`, `蛋白质`, `脂肪`, `骨量`, in `公斤`).
4. **Stock-Grade Single-Axis Trend Chart**:
   - Independent tabs for **`体重`** (showing dashed **`理想体重`** reference line and reference value), **`BMI`** (`18.5–23.9` WS/T 428 band), **`体脂率`**, **`肌肉量`**, and **`内脏脂肪`**.
   - 1+1 screen progressive loading with drag-to-pan, pinch/wheel zoom, and magnetic crosshair (zero 7d/30d/90d/All pills, zero window-change box).
5. **7-Segment LED Scale Pairing Display**:
   - Authentic dual-digit 7-segment LED animation with shared middle bar alternating diagonal `口` patterns + blinking `Wi-Fi` icon on both Web and Mini Program. Zero `"背面"` wording for RESET button.

---

## 4. Multi-Platform Architecture

- **Desktop (`>= 1200px`)**: Left frosted navigation sidebar (housing unit toggle) + central workspace + collapsible right detail pane.
- **Tablet (`768px – 1199px`)**: Collapsible left sidebar + adaptive 2-column Bento + spring bottom detail sheet.
- **Mobile (`< 768px`)**: Sticky compact top bar (with unit toggle) + floating bottom capsule dock + spring bottom sheet.
- **WeChat Mini Program (`miniprogram/`)**: Follows WeChat/system theme by default (`auto`), manual `跟随 / 浅色 / 深色` switch in Settings, native Canvas 2D `<bio-orb>`, `<spark-line>`, and `<trend-chart>`, and built-in 2.4G Esptouch provisioning wizard.
- **Home Assistant (`homeassistant/`)**: Shadow-DOM-safe custom Lovelace card (`phicomm-scale-card.js` v2.1.0) with forced-theme surface isolation, auto-discovered sibling entities, 15-segment visceral bar, 4-segment tissue bar, and 14-point sparkline.

---

## 5. Anti-Patterns (Strictly Banned)

- No emojis in UI.
- No raw `Ω` / `50kHz` hardware jargon in user-facing UI, and no `"光谱"` wording.
- No visible Demo Mode buttons in normal production UI.
- No `target_weight_kg`, no Docker references, no CSV export button, no 7d/30d/90d/All trend filter buttons, no `"背面"` RESET copy.
