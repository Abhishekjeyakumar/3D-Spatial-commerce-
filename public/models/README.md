# 3D Model Assets (`public/models/`)

All 3D models are stored locally as binary glTF 2.0 (`.glb`) assets in real-world meter scale.

## Included GLB Assets

| File | Product | Source / License |
| --- | --- | --- |
| `sofa.glb` | Modern Sofa | KhronosGroup `glTF-Sample-Assets` (`GlamVelvetSofa`, Wayfair CC-BY-4.0) |
| `chair.glb` | Wooden Chair | KhronosGroup `glTF-Sample-Assets` (`SheenChair`, Wayfair CC-BY-4.0) |
| `laptop.glb` | Laptop | Original procedural glTF 2.0 asset created for ARSpace (CC0 / MIT) |
| `coffee-table.glb` | Coffee Table | Original procedural glTF 2.0 asset created for ARSpace (CC0 / MIT) |
| `office-desk.glb` | Office Desk | Original procedural glTF 2.0 asset created for ARSpace (CC0 / MIT) |
| `desktop-monitor.glb` | Desktop Monitor | Original procedural glTF 2.0 asset created for ARSpace (CC0 / MIT) |
| `photo-frame.glb` | Photo Frame | Original procedural glTF 2.0 asset created for ARSpace (CC0 / MIT) |
| `abstract-poster.glb` | Abstract Poster | Original procedural glTF 2.0 asset created for ARSpace (CC0 / MIT) |

## Optional iOS USDZ Overrides

Google `<model-viewer>` automatically converts loaded `.glb` files to `.usdz` on-the-fly for Apple AR Quick Look when `ios-src` is omitted. If you want to supply pre-authored `.usdz` files for specific products:

1. Place the `.usdz` file in `public/models/` (for example, `public/models/sofa.usdz`).
2. Add `iosModelUrl: '/models/sofa.usdz'` to that product's entry in `src/data/products.ts`.
