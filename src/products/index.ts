/** Products whose whole way from the raw material is shown in a film. They stand on top of the side menu. */
export interface Product {
  id: string;
  /** Name in the menu. */
  name: string;
  /** Film in film/films.ts. */
  film: string;
  /** Other words it can be found by. */
  words: readonly string[];
}

export const PRODUCTS: readonly Product[] = [
  { id: 'can', name: 'Cola can', film: 'can', words: ['beverage can', 'soda can', 'aluminum can'] },
  { id: 'bottle', name: 'Water bottle', film: 'bottle', words: ['PET bottle', 'plastic bottle', 'preform'] },
  { id: 'bolt', name: 'Hexagon bolt', film: 'bolt', words: ['screw', 'fastener', 'M10'] },
  { id: 'cylinder', name: 'Hydraulic cylinder', film: 'cylinder', words: ['hydraulic piston', 'barrel', 'honed tube'] },
  { id: 'elbow', name: 'Pipe elbow', film: 'sand', words: ['flanged pipe', 'sand casting'] },
];
/** Heading in the menu, and the module name of products in the search. */
export const PRODUCTS_LABEL = 'Products';
export const PRODUCT = 'product';

export const productOf = (id: string | null | undefined): Product | undefined => PRODUCTS.find((p) => p.id === id);
/** Link to a product: `#p=can`. */
export const productHash = (id: string): string => `#p=${id}`;
export const parseProductHash = (hash: string): string | undefined => productOf(new URLSearchParams(hash.replace(/^#/, '')).get('p'))?.id;
