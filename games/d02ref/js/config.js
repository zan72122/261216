// 共通の寸法（単位はメートル。実物の大きさに寄せている）

// 砂場の内側（砂の面）
export const BOX = { x0: -0.86, x1: 0.86, z0: -0.62, z1: 0.36, top: 0.10, beam: 0.15 };

// 細かく形が変わる砂の領域（高さマップ）
export const HF = { x0: -0.40, z0: -0.38, s: 0.0016, W: 501, D: 451 };
HF.x1 = HF.x0 + (HF.W - 1) * HF.s; // 0.40
HF.z1 = HF.z0 + (HF.D - 1) * HF.s; // 0.34

// 建物を置いてよい範囲（高さマップの内側）
export const BUILD = { x0: HF.x0 + 0.07, x1: HF.x1 - 0.07, z0: HF.z0 + 0.07, z1: HF.z1 - 0.06 };

// 町の中心の目安（最初のフォークの跡の奥）
export const TOWN = { x: 0.0, z: -0.035 };

// アリの巣
export const NEST = { x: 0.25, z: -0.22 };

// 太陽の向き（光が来る方向）
export const SUN_DIR = [0.52, 0.74, 0.40];
