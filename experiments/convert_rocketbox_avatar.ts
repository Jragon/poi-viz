/**
 * Convert an upstream Microsoft Rocketbox FBX into the neutral performer VRM.
 *
 *   node --import tsx experiments/convert_rocketbox_avatar.ts <Male_Adult_16.fbx> <out.vrm>
 *
 * The surface and skin weights are kept. The converter raises the arms into a T-pose rest, gives
 * every bone a world-aligned rest frame, re-parents the clavicles and thighs to match the humanoid
 * hierarchy, folds the facial bones into the head, and replaces the textures with flat regions.
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  Box3,
  Matrix4,
  Quaternion,
  Vector3,
  type Bone,
  type Material,
  type SkinnedMesh
} from "three";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";

const [input, output] = process.argv.slice(2);
if (!input || !output)
  throw new Error("Usage: convert_rocketbox_avatar.ts <input.fbx> <output.vrm>");

// FBXLoader creates <img> elements for texture references. Nothing is fetched here.
const image = { addEventListener() {}, removeEventListener() {}, src: "" };
Object.assign(globalThis, { document: { createElementNS: () => ({ ...image }) } });

const METRES = 0.01;
// VRM 0.x avatars face −Z with their right side on +X.
const FACING = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);

type Joint = readonly [source: string, parent: string | null, human: string];
const joints: Joint[] = [
  ["Bip01_Pelvis", null, "hips"],
  ["Bip01_Spine", "Bip01_Pelvis", "spine"],
  ["Bip01_Spine1", "Bip01_Spine", "chest"],
  ["Bip01_Spine2", "Bip01_Spine1", "upperChest"],
  ["Bip01_Neck", "Bip01_Spine2", "neck"],
  ["Bip01_Head", "Bip01_Neck", "head"]
];
for (const [letter, side] of [
  ["L", "left"],
  ["R", "right"]
]) {
  const b = (name: string) => `Bip01_${letter}_${name}`;
  joints.push(
    [b("Thigh"), "Bip01_Pelvis", `${side}UpperLeg`],
    [b("Calf"), b("Thigh"), `${side}LowerLeg`],
    [b("Foot"), b("Calf"), `${side}Foot`],
    [b("Toe0"), b("Foot"), `${side}Toes`],
    [b("Clavicle"), "Bip01_Spine2", `${side}Shoulder`],
    [b("UpperArm"), b("Clavicle"), `${side}UpperArm`],
    [b("Forearm"), b("UpperArm"), `${side}LowerArm`],
    [b("Hand"), b("Forearm"), `${side}Hand`]
  );
  ["Thumb", "Index", "Middle", "Ring", "Little"].forEach((finger, i) => {
    joints.push(
      [b(`Finger${i}`), b("Hand"), `${side}${finger}Proximal`],
      [b(`Finger${i}1`), b(`Finger${i}`), `${side}${finger}Intermediate`],
      [b(`Finger${i}2`), b(`Finger${i}1`), `${side}${finger}Distal`]
    );
  });
}
const jointIndex = new Map(joints.map(([name], i) => [name, i]));

const bytes = readFileSync(input);
const source = new FBXLoader().parse(Uint8Array.from(bytes).buffer, "");
source.updateMatrixWorld(true);
const mesh = source.children.find((n): n is SkinnedMesh => (n as SkinnedMesh).isSkinnedMesh);
if (!mesh) throw new Error("The FBX has no skinned mesh.");
mesh.skeleton.update();
const sourceBones = new Map(mesh.skeleton.bones.map((bone) => [bone.name, bone]));
source.traverse((n) => {
  if ((n as Bone).isBone) sourceBones.set(n.name, n as Bone);
});

// ── Skeleton ────────────────────────────────────────────────────────────────
function sourcePosition(name: string) {
  const bone = sourceBones.get(name);
  if (!bone) throw new Error(`The FBX is missing ${name}.`);
  return bone.getWorldPosition(new Vector3()).multiplyScalar(METRES).applyQuaternion(FACING);
}
const bind = joints.map(([name]) => sourcePosition(name));
// Rotation from the A-pose bind to the T-pose rest, accumulated down each arm.
const raise = joints.map(() => new Quaternion());
const rest = bind.map((p) => p.clone());
const straighten: Record<string, string> = {
  UpperArm: "Forearm",
  Forearm: "Hand",
  Hand: "Finger2"
};
joints.forEach(([name, parent], i) => {
  if (parent === null) return;
  const p = jointIndex.get(parent)!;
  raise[i].copy(raise[p]);
  rest[i].copy(bind[i]).sub(bind[p]).applyQuaternion(raise[p]).add(rest[p]);
  const [, letter, part] = name.split("_");
  const child = part && straighten[part];
  if (!child) return;
  const axis = bind[jointIndex.get(`Bip01_${letter}_${child}`)!]
    .clone()
    .sub(bind[i])
    .applyQuaternion(raise[i])
    .normalize();
  const outward = new Vector3(letter === "R" ? 1 : -1, 0, 0);
  raise[i].premultiply(new Quaternion().setFromUnitVectors(axis, outward));
});

// ── Surface ─────────────────────────────────────────────────────────────────
const { position, uv, skinIndex, skinWeight } = mesh.geometry.attributes;
const materials = [mesh.material].flat() as Material[];
const vertices = Array.from({ length: position.count }, (_, i) =>
  mesh
    .getVertexPosition(i, new Vector3())
    .applyMatrix4(mesh.matrixWorld)
    .multiplyScalar(METRES)
    .applyQuaternion(FACING)
);
const positionKey = (v: Vector3) =>
  v
    .toArray()
    .map((n) => Math.round(n * 1e5))
    .join();

// Every garment is its own UV island, so islands give exact colour boundaries.
const islands: number[] = [];
const islandRoot = (i: number): number =>
  islands[i] === i ? i : (islands[i] = islandRoot(islands[i]));
const islandIds = new Map<string, number>();
const corners = vertices.map((v, i) => {
  const key = `${positionKey(v)}|${uv.getX(i).toFixed(4)}|${uv.getY(i).toFixed(4)}`;
  let id = islandIds.get(key);
  if (id === undefined) {
    islandIds.set(key, (id = islands.length));
    islands.push(id);
  }
  return id;
});
for (let i = 0; i < corners.length; i += 3) {
  islands[islandRoot(corners[i])] = islandRoot(corners[i + 1]);
  islands[islandRoot(corners[i + 1])] = islandRoot(corners[i + 2]);
}
const boxes = new Map<number, { box: Box3; head: boolean; triangles: number }>();
corners.forEach((id, i) => {
  const root = islandRoot(id);
  const group = mesh.geometry.groups.find((g) => i >= g.start && i < g.start + g.count)!;
  const head = materials[group.materialIndex!].name.endsWith("_head");
  if (!boxes.has(root)) boxes.set(root, { box: new Box3(), head, triangles: 0 });
  const island = boxes.get(root)!;
  island.box.expandByPoint(vertices[i]);
  island.triangles += 1 / 3;
});

const palette = {
  Skin: [0.73, 0.69, 0.64],
  Top: [0.115, 0.165, 0.215],
  Trousers: [0.045, 0.06, 0.085],
  Shoes: [0.024, 0.03, 0.042]
};
type Region = keyof typeof palette;
function region(root: number): Region | null {
  const { box, head, triangles } = boxes.get(root)!;
  const reach = Math.max(Math.abs(box.min.x), Math.abs(box.max.x));
  // Keep the face shell and eyeballs. Teeth and tongue sit behind closed lips.
  if (head) return triangles > 1000 || box.min.y > 1.66 ? "Skin" : null;
  if (box.max.y < 0.15) return "Shoes";
  if (box.max.y < 1) return "Trousers";
  if (box.min.y > 1.2 || reach < 0.22) return "Top";
  return triangles > 500 ? "Skin" : null; // The remainder is a wristwatch.
}

const normals = new Map<string, Vector3>();
const surfaces = Object.fromEntries(
  Object.keys(palette).map((name) => [
    name,
    { seen: new Map<string, number>(), vertices: [] as number[], indices: [] as number[] }
  ])
) as Record<Region, { seen: Map<string, number>; vertices: number[]; indices: number[] }>;
for (let i = 0; i < corners.length; i += 3) {
  const name = region(islandRoot(corners[i]));
  if (!name) continue;
  const [a, b, c] = [vertices[i], vertices[i + 1], vertices[i + 2]];
  const face = b.clone().sub(a).cross(c.clone().sub(a));
  const surface = surfaces[name];
  for (const j of [i, i + 1, i + 2]) {
    const key = positionKey(vertices[j]);
    normals.set(key, (normals.get(key) ?? new Vector3()).add(face));
    let index = surface.seen.get(key);
    if (index === undefined) {
      surface.seen.set(key, (index = surface.vertices.length));
      surface.vertices.push(j);
    }
    surface.indices.push(index);
  }
}

function weights(i: number) {
  const totals = new Map<number, number>();
  const from = [0, 1, 2, 3].map((k) => skinIndex.getComponent(i, k));
  const amount = [0, 1, 2, 3].map((k) => skinWeight.getComponent(i, k));
  from.forEach((b, k) => {
    if (!amount[k]) return;
    let bone = mesh!.skeleton.bones[b];
    while (!jointIndex.has(bone.name)) {
      if (!(bone.parent as Bone | null)?.isBone) throw new Error(`Unmapped bone ${bone.name}`);
      bone = bone.parent as Bone;
    }
    const joint = jointIndex.get(bone.name)!;
    totals.set(joint, (totals.get(joint) ?? 0) + amount[k]);
  });
  const sum = [...totals.values()].reduce((a, b) => a + b, 0);
  const entries = [...totals].map(([joint, w]) => [joint, w / sum]);
  while (entries.length < 4) entries.push([0, 0]);
  return entries;
}

// ── GLB ─────────────────────────────────────────────────────────────────────
const chunks: Buffer[] = [];
const bufferViews: object[] = [];
const accessors: object[] = [];
let offset = 0;
function accessor(
  data: Float32Array | Uint16Array | Uint8Array,
  type: string,
  componentType: number,
  count: number,
  extra: object = {}
) {
  const raw = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  const padded = Buffer.concat([raw, Buffer.alloc((4 - (raw.length % 4)) % 4)]);
  bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: raw.length });
  chunks.push(padded);
  offset += padded.length;
  accessors.push({ bufferView: bufferViews.length - 1, componentType, count, type, ...extra });
  return accessors.length - 1;
}

const primitives = (Object.keys(palette) as Region[]).map((name, material) => {
  const surface = surfaces[name];
  const count = surface.vertices.length;
  const points = surface.vertices.map((i) => vertices[i]);
  const box = new Box3().setFromPoints(points);
  const skin = surface.vertices.map(weights);
  return {
    material,
    attributes: {
      POSITION: accessor(
        new Float32Array(points.flatMap((v) => v.toArray())),
        "VEC3",
        5126,
        count,
        { min: box.min.toArray().map(Math.fround), max: box.max.toArray().map(Math.fround) }
      ),
      NORMAL: accessor(
        new Float32Array(
          points.flatMap((v) => normals.get(positionKey(v))!.clone().normalize().toArray())
        ),
        "VEC3",
        5126,
        count
      ),
      JOINTS_0: accessor(
        new Uint8Array(skin.flatMap((w) => w.map(([joint]) => joint))),
        "VEC4",
        5121,
        count
      ),
      WEIGHTS_0: accessor(
        new Float32Array(skin.flatMap((w) => w.map(([, weight]) => weight))),
        "VEC4",
        5126,
        count
      )
    },
    indices: accessor(new Uint16Array(surface.indices), "SCALAR", 5123, surface.indices.length)
  };
});
const inverseBind = accessor(
  new Float32Array(
    joints.flatMap((_, i) =>
      new Matrix4()
        .compose(bind[i], raise[i].clone().invert(), new Vector3(1, 1, 1))
        .invert()
        .toArray()
    )
  ),
  "MAT4",
  5126,
  joints.length
);

const nodes: Record<string, unknown>[] = joints.map(([name, parent, human], i) => {
  const children = joints.flatMap(([, p], j) => (p === name ? [j] : []));
  const local = parent === null ? rest[i] : rest[i].clone().sub(rest[jointIndex.get(parent)!]);
  return { name: human, translation: local.toArray(), ...(children.length && { children }) };
});
nodes.push({ name: "performer", mesh: 0, skin: 0 });

const gltf = {
  asset: { version: "2.0", generator: "poi-viz convert_rocketbox_avatar" },
  extensionsUsed: ["VRM"],
  scene: 0,
  scenes: [{ nodes: [0, joints.length] }],
  nodes,
  meshes: [{ name: "performer", primitives }],
  skins: [{ joints: joints.map((_, i) => i), skeleton: 0, inverseBindMatrices: inverseBind }],
  materials: Object.entries(palette).map(([name, color]) => ({
    name,
    pbrMetallicRoughness: {
      baseColorFactor: [...color, 1],
      metallicFactor: 0,
      roughnessFactor: 0.8
    }
  })),
  accessors,
  bufferViews,
  buffers: [{ byteLength: offset }],
  extensions: {
    VRM: {
      specVersion: "0.0",
      exporterVersion: "poi-viz convert_rocketbox_avatar",
      meta: {
        title: "Neutral performer (Rocketbox Male_Adult_16)",
        version: "1.0",
        author: "Microsoft Rocketbox, adapted for poi-viz",
        reference: "https://github.com/microsoft/Microsoft-Rocketbox",
        allowedUserName: "Everyone",
        commercialUssageName: "Allow",
        licenseName: "Other",
        otherLicenseUrl: "https://github.com/microsoft/Microsoft-Rocketbox/blob/master/LICENSE.md"
      },
      humanoid: { humanBones: joints.map(([, , bone], node) => ({ bone, node })) },
      materialProperties: Object.keys(palette).map((name) => ({
        name,
        shader: "VRM_USE_GLTFSHADER"
      }))
    }
  }
};

function chunk(type: string, data: Buffer, pad: number) {
  const body = Buffer.concat([data, Buffer.alloc((4 - (data.length % 4)) % 4, pad)]);
  const header = Buffer.alloc(8);
  header.writeUInt32LE(body.length, 0);
  header.write(type, 4, "latin1");
  return Buffer.concat([header, body]);
}
const body = Buffer.concat([
  chunk("JSON", Buffer.from(JSON.stringify(gltf)), 0x20),
  chunk("BIN\0", Buffer.concat(chunks), 0)
]);
const header = Buffer.alloc(12);
header.write("glTF", 0, "latin1");
header.writeUInt32LE(2, 4);
header.writeUInt32LE(12 + body.length, 8);
writeFileSync(output, Buffer.concat([header, body]));
for (const [name, s] of Object.entries(surfaces))
  console.log(name, s.vertices.length, "vertices", s.indices.length / 3, "triangles");
