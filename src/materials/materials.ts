/**
 * Engineering Material Library with Mechanical, Thermal, Machining & Metallic Appearance Properties.
 */

export type MaterialGroup =
  | 'Aluminum Alloys'
  | 'Copper & Brass'
  | 'Carbon & Alloy Steels'
  | 'Stainless & Titanium'
  | 'Cast Iron & Custom'
  | 'Thermoplastics'
  | 'Thermosets & Elastomers'
  | 'Composites & Fibers';

export interface PolymerData {
  /** Glass-transition temperature, °C */
  Tg: number;
  /** Thermal diffusivity, mm²/s */
  alphaTh: number;
  /** Reference melt viscosity at 1000 s⁻¹ and processing T, Pa·s */
  etaRef: number;
  /** Power-law shear-thinning index (1 = Newtonian, < 1 shear thinning) */
  powerIndex: number;
  /** Typical processing melt temperature, °C */
  Tproc: number;
  /** Ejection temperature, °C */
  Teject: number;
  /** Linear thermal expansion coefficient, 10⁻⁶ /°C */
  cte: number;
  /** Polymer class note */
  kind: 'thermoplastic_amorphous' | 'thermoplastic_semicryst' | 'thermoset' | 'elastomer' | 'composite';
}

export interface MetalPalette {
  /** Primary stock body color */
  base: string;
  /** Specular cylindrical highlight color */
  highlight: string;
  /** Shadow / edge depth color */
  shadow: string;
  /** Freshly deformed, cold-worked, or machined bright surface */
  machined: string;
  /** Chip / high-shear color (includes thermal oxidation tint on steels) */
  chip: string;
}

export interface Material {
  id: string;
  name: string;
  group: MaterialGroup;
  /** Strength coefficient, MPa */
  K: number;
  /** Strain-hardening exponent */
  n: number;
  /** Yield strength, MPa */
  Y: number;
  /** Ultimate tensile strength, MPa */
  UTS: number;
  /** Elastic modulus, GPa */
  E: number;
  /** Poisson's ratio */
  nu: number;
  /** Density, kg/m³ */
  density: number;
  /** Melting temperature, °C */
  Tm: number;
  /** Typical specific cutting energy u_t, W·s/mm³ */
  ut: number;
  /** Visual metallic palette at room temperature */
  palette: MetalPalette;
  /** Optional polymer / composite parameters */
  polymer?: PolymerData;
}

export type MaterialPropKey = 'K' | 'n' | 'Y' | 'UTS' | 'E' | 'nu' | 'density' | 'Tm' | 'ut';

export const MATERIAL_PROP_META: Record<
  MaterialPropKey,
  { label: string; symbol: string; unit: string; min: number; max: number }
> = {
  K: { label: 'Strength coefficient', symbol: 'K', unit: 'MPa', min: 1, max: 5000 },
  n: { label: 'Strain-hardening exponent', symbol: 'n', unit: '', min: 0, max: 1 },
  Y: { label: 'Yield strength', symbol: 'Y', unit: 'MPa', min: 1, max: 5000 },
  UTS: { label: 'Tensile strength', symbol: '\\text{UTS}', unit: 'MPa', min: 1, max: 5000 },
  E: { label: 'Elastic modulus', symbol: 'E', unit: 'GPa', min: 0.01, max: 1000 },
  nu: { label: "Poisson's ratio", symbol: '\\nu', unit: '', min: 0, max: 0.5 },
  density: { label: 'Density', symbol: '\\rho', unit: 'kg/m³', min: 100, max: 25000 },
  Tm: { label: 'Melting temperature', symbol: 'T_m', unit: '°C', min: 0, max: 4000 },
  ut: { label: 'Specific cutting energy', symbol: 'u_t', unit: 'W·s/mm³', min: 0.05, max: 20 },
};

// Authentic room-temperature metallic palettes
const PAL_ALUMINUM: MetalPalette = {
  base: '#cdd5df',
  highlight: '#f1f5f9',
  shadow: '#94a0b0',
  machined: '#e2e8f0',
  chip: '#dce3ec',
};

const PAL_COPPER: MetalPalette = {
  base: '#c86d51',
  highlight: '#eba38a',
  shadow: '#8c412a',
  machined: '#dd8366',
  chip: '#d47455',
};

const PAL_BRASS_YELLOW: MetalPalette = {
  base: '#cfa83c',
  highlight: '#f3d97d',
  shadow: '#8f6e17',
  machined: '#e3be4e',
  chip: '#dbb23f',
};

const PAL_BRASS_RED: MetalPalette = {
  base: '#c48c3f',
  highlight: '#e8b974',
  shadow: '#875a1b',
  machined: '#d69f52',
  chip: '#cf9545',
};

const PAL_CARBON_STEEL: MetalPalette = {
  base: '#6c7582',
  highlight: '#9aa4b2',
  shadow: '#434a54',
  machined: '#949ead',
  chip: '#b8864b', // straw-bronze thermal tint on steel chips
};

const PAL_HOT_ROLLED_STEEL: MetalPalette = {
  base: '#58606b',
  highlight: '#848e9c',
  shadow: '#363c44',
  machined: '#8e98a6',
  chip: '#a67b48',
};

const PAL_STAINLESS: MetalPalette = {
  base: '#a3adb8',
  highlight: '#d9e0e7',
  shadow: '#6c7682',
  machined: '#bfc8d2',
  chip: '#b59b6d',
};

const PAL_TITANIUM: MetalPalette = {
  base: '#8d8a81',
  highlight: '#bab7ae',
  shadow: '#5c5952',
  machined: '#a6a39a',
  chip: '#c49a6c',
};

const PAL_CAST_IRON: MetalPalette = {
  base: '#4d5259',
  highlight: '#737982',
  shadow: '#2e3237',
  machined: '#6d747e',
  chip: '#5e646d',
};

const PAL_POLY_LIGHT: MetalPalette = {
  base: '#d8e2ec',
  highlight: '#f8fafc',
  shadow: '#64748b',
  machined: '#e2e8f0',
  chip: '#cbd5e1',
};

const PAL_POLY_BLUE: MetalPalette = {
  base: '#60a5fa',
  highlight: '#bfdbfe',
  shadow: '#1e40af',
  machined: '#93c5fd',
  chip: '#3b82f6',
};

const PAL_POLY_AMBER: MetalPalette = {
  base: '#d97706',
  highlight: '#fde68a',
  shadow: '#78350f',
  machined: '#f59e0b',
  chip: '#b45309',
};

const PAL_ELASTOMER: MetalPalette = {
  base: '#334155',
  highlight: '#64748b',
  shadow: '#0f172a',
  machined: '#475569',
  chip: '#1e293b',
};

const PAL_COMPOSITE: MetalPalette = {
  base: '#3f3f46',
  highlight: '#71717a',
  shadow: '#18181b',
  machined: '#52525b',
  chip: '#27272a',
};

export const METAL_GROUPS: MaterialGroup[] = [
  'Aluminum Alloys',
  'Copper & Brass',
  'Carbon & Alloy Steels',
  'Stainless & Titanium',
  'Cast Iron & Custom',
];

export const POLYMER_GROUPS: MaterialGroup[] = [
  'Thermoplastics',
  'Thermosets & Elastomers',
  'Composites & Fibers',
];

export const ALL_MATERIAL_GROUPS: MaterialGroup[] = [...METAL_GROUPS, ...POLYMER_GROUPS];

const al = { E: 70, nu: 0.33, density: 2700, Tm: 660, ut: 0.75, palette: PAL_ALUMINUM };
const st = { E: 200, nu: 0.3, density: 7850, Tm: 1500, ut: 2.8, palette: PAL_CARBON_STEEL };

export const MATERIALS: Material[] = [
  { id: 'al1100o', name: 'Aluminum 1100-O (Commercially Pure)', group: 'Aluminum Alloys', K: 180, n: 0.2, Y: 35, UTS: 90, ...al, ut: 0.65 },
  { id: 'al2024t4', name: 'Aluminum 2024-T4 (Aerospace)', group: 'Aluminum Alloys', K: 690, n: 0.16, Y: 325, UTS: 470, ...al, density: 2780, Tm: 640, ut: 0.9 },
  { id: 'al5052o', name: 'Aluminum 5052-O (Sheet Alloy)', group: 'Aluminum Alloys', K: 210, n: 0.13, Y: 90, UTS: 195, ...al, density: 2680, Tm: 650, ut: 0.75 },
  { id: 'al6061o', name: 'Aluminum 6061-O (Annealed)', group: 'Aluminum Alloys', K: 205, n: 0.2, Y: 55, UTS: 125, ...al, Tm: 650, ut: 0.75 },
  { id: 'al6061t6', name: 'Aluminum 6061-T6 (Solution Heat-Treated)', group: 'Aluminum Alloys', K: 410, n: 0.05, Y: 275, UTS: 310, ...al, Tm: 650, ut: 0.85 },
  { id: 'al7075o', name: 'Aluminum 7075-O', group: 'Aluminum Alloys', K: 400, n: 0.17, Y: 105, UTS: 230, ...al, density: 2810, Tm: 635, ut: 0.85 },
  {
    id: 'cu',
    name: 'Copper C11000, Annealed',
    group: 'Copper & Brass',
    K: 315,
    n: 0.54,
    Y: 70,
    UTS: 220,
    E: 115,
    nu: 0.34,
    density: 8960,
    Tm: 1083,
    ut: 1.9,
    palette: PAL_COPPER,
  },
  {
    id: 'brass7030',
    name: 'Cartridge Brass 70-30, Annealed',
    group: 'Copper & Brass',
    K: 895,
    n: 0.49,
    Y: 105,
    UTS: 330,
    E: 110,
    nu: 0.34,
    density: 8530,
    Tm: 950,
    ut: 1.6,
    palette: PAL_BRASS_YELLOW,
  },
  {
    id: 'brass8515',
    name: 'Red Brass 85-15, Cold-Rolled',
    group: 'Copper & Brass',
    K: 580,
    n: 0.34,
    Y: 300,
    UTS: 400,
    E: 115,
    nu: 0.34,
    density: 8750,
    Tm: 1000,
    ut: 1.7,
    palette: PAL_BRASS_RED,
  },
  { id: 'steel_lowc', name: 'Low-Carbon Steel (AISI 1018), Annealed', group: 'Carbon & Alloy Steels', K: 530, n: 0.26, Y: 250, UTS: 400, ...st, ut: 2.3 },
  {
    id: 'steel1045',
    name: 'Medium-Carbon Steel (AISI 1045), Hot-Rolled',
    group: 'Carbon & Alloy Steels',
    K: 965,
    n: 0.14,
    Y: 310,
    UTS: 565,
    ...st,
    ut: 2.8,
    palette: PAL_HOT_ROLLED_STEEL,
  },
  { id: 'steel1112a', name: 'Free-Machining Steel 1112, Annealed', group: 'Carbon & Alloy Steels', K: 760, n: 0.19, Y: 300, UTS: 470, ...st, ut: 2.1 },
  { id: 'steel1112cr', name: 'Free-Machining Steel 1112, Cold-Rolled', group: 'Carbon & Alloy Steels', K: 760, n: 0.08, Y: 500, UTS: 600, ...st, ut: 2.4 },
  { id: 'steel4135', name: 'Chromoly Alloy Steel 4135, Annealed', group: 'Carbon & Alloy Steels', K: 1015, n: 0.17, Y: 360, UTS: 600, ...st, ut: 3.2 },
  { id: 'steel4340', name: 'Ni-Cr-Mo Alloy Steel 4340, Annealed', group: 'Carbon & Alloy Steels', K: 640, n: 0.15, Y: 470, UTS: 745, ...st, ut: 3.4 },
  {
    id: 'ss304',
    name: 'Austenitic Stainless Steel 304, Annealed',
    group: 'Stainless & Titanium',
    K: 1275,
    n: 0.45,
    Y: 205,
    UTS: 515,
    E: 193,
    nu: 0.29,
    density: 8000,
    Tm: 1450,
    ut: 3.6,
    palette: PAL_STAINLESS,
  },
  {
    id: 'ss410',
    name: 'Martensitic Stainless Steel 410, Annealed',
    group: 'Stainless & Titanium',
    K: 960,
    n: 0.1,
    Y: 275,
    UTS: 480,
    E: 200,
    nu: 0.28,
    density: 7800,
    Tm: 1500,
    ut: 3.3,
    palette: PAL_STAINLESS,
  },
  {
    id: 'ti6al4v',
    name: 'Titanium Alloy Ti-6Al-4V (Grade 5)',
    group: 'Stainless & Titanium',
    K: 1380,
    n: 0.06,
    Y: 880,
    UTS: 950,
    E: 114,
    nu: 0.34,
    density: 4430,
    Tm: 1660,
    ut: 4.2,
    palette: PAL_TITANIUM,
  },
  {
    id: 'cast_iron',
    name: 'Gray Cast Iron (ASTM A48 Class 30)',
    group: 'Cast Iron & Custom',
    K: 650,
    n: 0.1,
    Y: 210,
    UTS: 220,
    E: 110,
    nu: 0.26,
    density: 7150,
    Tm: 1200,
    ut: 1.6,
    palette: PAL_CAST_IRON,
  },
  {
    id: 'custom',
    name: 'Custom Engineering Alloy',
    group: 'Cast Iron & Custom',
    K: 500,
    n: 0.2,
    Y: 250,
    UTS: 400,
    E: 200,
    nu: 0.3,
    density: 7850,
    Tm: 1500,
    ut: 2.5,
    palette: PAL_CARBON_STEEL,
  },
  // ── Thermoplastics ──
  {
    id: 'ldpe',
    name: 'LDPE (Low-Density Polyethylene)',
    group: 'Thermoplastics',
    K: 20,
    n: 0.15,
    Y: 12,
    UTS: 16,
    E: 0.25,
    nu: 0.45,
    density: 920,
    Tm: 115,
    ut: 0.25,
    palette: PAL_POLY_LIGHT,
    polymer: { Tg: -110, alphaTh: 0.11, etaRef: 80, powerIndex: 0.55, Tproc: 185, Teject: 60, cte: 180, kind: 'thermoplastic_semicryst' },
  },
  {
    id: 'hdpe',
    name: 'HDPE (High-Density Polyethylene)',
    group: 'Thermoplastics',
    K: 38,
    n: 0.12,
    Y: 26,
    UTS: 32,
    E: 1.1,
    nu: 0.42,
    density: 955,
    Tm: 135,
    ut: 0.3,
    palette: PAL_POLY_BLUE,
    polymer: { Tg: -90, alphaTh: 0.12, etaRef: 160, powerIndex: 0.48, Tproc: 210, Teject: 70, cte: 130, kind: 'thermoplastic_semicryst' },
  },
  {
    id: 'pp',
    name: 'Polypropylene (PP)',
    group: 'Thermoplastics',
    K: 42,
    n: 0.12,
    Y: 32,
    UTS: 38,
    E: 1.5,
    nu: 0.42,
    density: 905,
    Tm: 170,
    ut: 0.32,
    palette: PAL_POLY_LIGHT,
    polymer: { Tg: -15, alphaTh: 0.095, etaRef: 120, powerIndex: 0.42, Tproc: 230, Teject: 85, cte: 100, kind: 'thermoplastic_semicryst' },
  },
  {
    id: 'pvc',
    name: 'Rigid PVC (Polyvinyl Chloride)',
    group: 'Thermoplastics',
    K: 65,
    n: 0.1,
    Y: 48,
    UTS: 55,
    E: 3.0,
    nu: 0.38,
    density: 1380,
    Tm: 190,
    ut: 0.4,
    palette: PAL_POLY_BLUE,
    polymer: { Tg: 87, alphaTh: 0.085, etaRef: 420, powerIndex: 0.38, Tproc: 190, Teject: 65, cte: 65, kind: 'thermoplastic_amorphous' },
  },
  {
    id: 'pmma',
    name: 'Acrylic (PMMA)',
    group: 'Thermoplastics',
    K: 80,
    n: 0.08,
    Y: 60,
    UTS: 70,
    E: 3.1,
    nu: 0.37,
    density: 1180,
    Tm: 220,
    ut: 0.45,
    palette: PAL_POLY_LIGHT,
    polymer: { Tg: 105, alphaTh: 0.105, etaRef: 260, powerIndex: 0.4, Tproc: 240, Teject: 80, cte: 70, kind: 'thermoplastic_amorphous' },
  },
  {
    id: 'pc',
    name: 'Polycarbonate (PC)',
    group: 'Thermoplastics',
    K: 82,
    n: 0.1,
    Y: 62,
    UTS: 68,
    E: 2.4,
    nu: 0.37,
    density: 1200,
    Tm: 265,
    ut: 0.48,
    palette: PAL_POLY_BLUE,
    polymer: { Tg: 150, alphaTh: 0.11, etaRef: 650, powerIndex: 0.65, Tproc: 290, Teject: 110, cte: 65, kind: 'thermoplastic_amorphous' },
  },
  {
    id: 'pa66',
    name: 'Nylon 6,6 (Polyamide PA)',
    group: 'Thermoplastics',
    K: 95,
    n: 0.12,
    Y: 70,
    UTS: 82,
    E: 2.8,
    nu: 0.39,
    density: 1140,
    Tm: 265,
    ut: 0.45,
    palette: PAL_POLY_LIGHT,
    polymer: { Tg: 57, alphaTh: 0.115, etaRef: 180, powerIndex: 0.62, Tproc: 285, Teject: 95, cte: 85, kind: 'thermoplastic_semicryst' },
  },
  {
    id: 'ptfe',
    name: 'PTFE (Polytetrafluoroethylene / Teflon)',
    group: 'Thermoplastics',
    K: 36,
    n: 0.14,
    Y: 18,
    UTS: 28,
    E: 0.5,
    nu: 0.46,
    density: 2170,
    Tm: 327,
    ut: 0.28,
    palette: PAL_POLY_LIGHT,
    polymer: { Tg: 126, alphaTh: 0.09, etaRef: 900, powerIndex: 0.5, Tproc: 360, Teject: 100, cte: 120, kind: 'thermoplastic_semicryst' },
  },
  // ── Thermosets & Elastomers ──
  {
    id: 'epoxy',
    name: 'Epoxy (Thermosetting Matrix)',
    group: 'Thermosets & Elastomers',
    K: 90,
    n: 0.05,
    Y: 65,
    UTS: 75,
    E: 3.5,
    nu: 0.35,
    density: 1200,
    Tm: 200,
    ut: 0.5,
    palette: PAL_POLY_AMBER,
    polymer: { Tg: 140, alphaTh: 0.1, etaRef: 5, powerIndex: 0.9, Tproc: 150, Teject: 90, cte: 55, kind: 'thermoset' },
  },
  {
    id: 'phenolic',
    name: 'Phenolic Resin (Thermoset)',
    group: 'Thermosets & Elastomers',
    K: 80,
    n: 0.04,
    Y: 55,
    UTS: 60,
    E: 7.0,
    nu: 0.33,
    density: 1350,
    Tm: 210,
    ut: 0.55,
    palette: PAL_POLY_AMBER,
    polymer: { Tg: 170, alphaTh: 0.12, etaRef: 12, powerIndex: 0.85, Tproc: 165, Teject: 100, cte: 45, kind: 'thermoset' },
  },
  {
    id: 'rubber',
    name: 'Vulcanized Elastomer (Natural Rubber)',
    group: 'Thermosets & Elastomers',
    K: 25,
    n: 0.3,
    Y: 8,
    UTS: 24,
    E: 0.05,
    nu: 0.49,
    density: 1150,
    Tm: 160,
    ut: 0.2,
    palette: PAL_ELASTOMER,
    polymer: { Tg: -70, alphaTh: 0.08, etaRef: 300, powerIndex: 0.5, Tproc: 150, Teject: 60, cte: 220, kind: 'elastomer' },
  },
  // ── Reinforced Plastics / Composites ──
  {
    id: 'gfrp',
    name: 'Glass-Fiber Reinforced Epoxy (GFRP)',
    group: 'Composites & Fibers',
    K: 750,
    n: 0.03,
    Y: 700,
    UTS: 750,
    E: 35,
    nu: 0.28,
    density: 1950,
    Tm: 220,
    ut: 1.2,
    palette: PAL_POLY_AMBER,
    polymer: { Tg: 145, alphaTh: 0.18, etaRef: 5, powerIndex: 0.9, Tproc: 150, Teject: 80, cte: 18, kind: 'composite' },
  },
  {
    id: 'cfrp',
    name: 'Carbon/Graphite-Fiber Reinforced Epoxy (CFRP)',
    group: 'Composites & Fibers',
    K: 1400,
    n: 0.02,
    Y: 1350,
    UTS: 1500,
    E: 140,
    nu: 0.27,
    density: 1580,
    Tm: 240,
    ut: 1.8,
    palette: PAL_COMPOSITE,
    polymer: { Tg: 160, alphaTh: 0.25, etaRef: 5, powerIndex: 0.9, Tproc: 175, Teject: 90, cte: 2, kind: 'composite' },
  },
  {
    id: 'afrp',
    name: 'Aramid (Kevlar)-Fiber Reinforced Epoxy',
    group: 'Composites & Fibers',
    K: 1200,
    n: 0.03,
    Y: 1150,
    UTS: 1250,
    E: 75,
    nu: 0.34,
    density: 1380,
    Tm: 230,
    ut: 1.4,
    palette: PAL_POLY_AMBER,
    polymer: { Tg: 150, alphaTh: 0.16, etaRef: 5, powerIndex: 0.9, Tproc: 160, Teject: 85, cte: 4, kind: 'composite' },
  },
];

export function getMaterial(id: string): Material {
  return MATERIALS.find((m) => m.id === id) ?? MATERIALS[0];
}
