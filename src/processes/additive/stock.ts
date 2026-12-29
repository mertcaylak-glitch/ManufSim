/** What the parts are made of. */
import { getMaterial, type Material, type MetalPalette } from '../../materials/materials';
import type { AmMode } from './model';

const PAPER: MetalPalette = { base: '#e6d3b1', highlight: '#f6ead2', shadow: '#8d7447', machined: '#efe0c4', chip: '#cdb486' };
const CURED: MetalPalette = { base: '#d9b25f', highlight: '#f2dca6', shadow: '#7d5c1f', machined: '#e6c57d', chip: '#c99a3d' };

/** Usual material of each process (the calculation does not need its strength, so there is nothing to choose). */
export const STOCK: Record<AmMode, { name: string; pal: MetalPalette }> = {
  fff: { name: 'Thermoplastic filament (ABS, PLA)', pal: getMaterial('pp').palette },
  sla: { name: 'Photopolymer resin', pal: CURED },
  dlp: { name: 'Photopolymer resin', pal: CURED },
  mjet: { name: 'Photopolymer, wax-like support', pal: CURED },
  sls: { name: 'Polyamide powder', pal: getMaterial('pa66').palette },
  lpbf: { name: 'Ti-6Al-4V powder', pal: getMaterial('ti6al4v').palette },
  ebm: { name: 'Ti-6Al-4V powder', pal: getMaterial('ti6al4v').palette },
  binder: { name: 'Stainless steel powder', pal: getMaterial('ss304').palette },
  ded: { name: 'Ti-6Al-4V powder', pal: getMaterial('ti6al4v').palette },
  lom: { name: 'Paper with adhesive', pal: PAPER },
};

const METAL: readonly AmMode[] = ['lpbf', 'ebm', 'binder', 'ded'];
/** The same as materials for the 3D view. */
const LOOK = new Map((Object.keys(STOCK) as AmMode[]).map((mode): [AmMode, Material] =>
  [mode, { ...getMaterial(METAL.includes(mode) ? 'ti6al4v' : 'pp'), id: `additive-${mode}`, name: STOCK[mode].name, palette: STOCK[mode].pal }]));
export const stockOf = (mode: AmMode): Material | undefined => LOOK.get(mode);
