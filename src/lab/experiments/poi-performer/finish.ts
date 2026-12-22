import {
  Color,
  DataTexture,
  LinearFilter,
  MeshStandardMaterial,
  SkinnedMesh,
  Vector3,
  type Object3D,
  Texture,
  type Material
} from "three";

// Aurora has separate wire and face primitives. Share the same matte finish
// across both, with colour boundaries in the undeformed T-pose.
export function finishAurora(scene: Object3D) {
  const size = 1024;
  const data = new Uint8Array(size * size * 4);
  const color = new Color();
  for (let row = 0; row < size; row++)
    for (let col = 0; col < size; col++) {
      const x = (col / size - 0.5) * 2,
        y = (row / size) * 2;
      const lateral = Math.abs(x);
      const shirt = y < 1.34 + 0.065 * Math.min(1, lateral * 10) && lateral < 0.165;
      const cuff = lateral > 0.606 && lateral < 0.64;
      // The head occupies a separate strip with depth on the horizontal axis.
      const hair = y > 1.385 && x > 0.8 && y > 1.495 - (x - 0.9) * 0.69;
      const hex = hair
        ? 0x3a3030
        : y < 0.12
          ? 0x263240
          : y < 0.92
            ? 0x303d50
            : shirt
              ? 0x53657a
              : cuff
                ? x < 0
                  ? 0x0084ad
                  : 0xf04a27
                : 0xd3aa87;
      color.setHex(hex);
      data.set([color.r * 255, color.g * 255, color.b * 255, 255], 4 * (row * size + col));
    }
  const map = new DataTexture(data, size, size);
  map.magFilter = map.minFilter = LinearFilter;
  map.needsUpdate = true;
  const finish = new MeshStandardMaterial({ map, roughness: 0.74 });
  const old = new Set<Material>();
  const normals = new Map<string, Vector3>();
  const meshes: SkinnedMesh[] = [];
  const key = (v: Vector3) => [v.x, v.y, v.z].map((n) => Math.round(n * 10000)).join(",");

  scene.traverse((node) => {
    if (!(node instanceof SkinnedMesh)) return;
    meshes.push(node);
    const { position, uv } = node.geometry.attributes;
    const points = Array.from({ length: position.count }, (_, i) => {
      const v = node.getVertexPosition(i, new Vector3());
      const x = v.y > 1.385 && Math.abs(v.x) < 0.1 ? 0.9 + v.z * 0.79 : v.x;
      uv.setXY(i, x * 0.5 + 0.5, v.y * 0.5);
      return v;
    });
    // Weight by triangle area so the thin bevels don't dominate the lighting.
    const index = node.geometry.index!;
    for (let i = 0; i < index.count; i += 3) {
      const a = points[index.getX(i)],
        b = points[index.getX(i + 1)],
        c = points[index.getX(i + 2)];
      const face = b.clone().sub(a).cross(c.clone().sub(a));
      for (const v of [a, b, c]) {
        const id = key(v);
        normals.set(id, (normals.get(id) ?? new Vector3()).add(face));
      }
    }
    uv.needsUpdate = true;
    for (const material of [node.material].flat()) old.add(material);
    node.material = finish;
  });
  // Average split normals across the original wire seams without welding
  // skin weights or changing the surface.
  for (const mesh of meshes) {
    const { position, normal } = mesh.geometry.attributes;
    const v = new Vector3();
    for (let i = 0; i < position.count; i++) {
      const n = normals.get(key(mesh.getVertexPosition(i, v)))?.normalize();
      if (n) normal.setXYZ(i, n.x, n.y, n.z);
    }
    normal.needsUpdate = true;
  }
  for (const material of old) {
    for (const property of Object.values(material))
      if (property instanceof Texture) property.dispose();
    material.dispose();
  }
}
