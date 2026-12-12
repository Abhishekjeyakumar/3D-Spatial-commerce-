export type ProductCategory = 'Furniture' | 'Electronics' | 'Wall Decor';

export type PlacementType = 'horizontal' | 'vertical';

export type SurfaceTarget = 'floor' | 'table' | 'wall';

export interface Product {
  id: string;
  name: string;
  category: ProductCategory;
  description: string;
  price: number;
  image: string;
  modelUrl: string;
  iosModelUrl?: string;
  width: number; // meters
  height: number; // meters
  depth: number; // meters
  placementType: PlacementType;
  surfaceTarget: SurfaceTarget;
}
