import * as THREE from 'three';

/** Объёмная рифлёная глазурь, открытый край и внутренняя стенка одной непрерывной формы. */
function flutedCeramic() {
  const profile = [
    [0, 0], [30, 0], [35, 1], [38, 4], [40, 10], [41, 17],
    [42, 70], [42, 77], [42, 81], [41, 82], [39, 82], [38, 81],
    [38, 74], [37, 13], [34, 8], [0, 8],
  ].map(([r, y]) => new THREE.Vector2(r! / 1000, y! / 1000));
  const geometry = new THREE.LatheGeometry(profile, 160);
  const vertices = geometry.attributes.position!;
  for (let i = 0; i < vertices.count; i++) {
    const ring = i % profile.length;
    if (ring < 3 || ring > 7) continue;
    const x = vertices.getX(i);
    const z = vertices.getZ(i);
    const fade = ring === 3 || ring === 7 ? 0.35 : 1;
    const scale = 1 + fade * 0.022 * Math.cos(40 * Math.atan2(z, x));
    vertices.setXYZ(i, x * scale, vertices.getY(i), z * scale);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Полупрозрачный пар. Две плоскости всегда обращены к камере, текстура общая. */
function steamTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  const fade = ctx.createLinearGradient(0, 0, 0, 192);
  fade.addColorStop(0, 'transparent');
  fade.addColorStop(0.65, '#fff8ea');
  fade.addColorStop(1, 'transparent');
  ctx.strokeStyle = fade;
  ctx.lineWidth = 12;
  ctx.filter = 'blur(7px)';
  ctx.beginPath();
  ctx.moveTo(42, 192);
  ctx.bezierCurveTo(8, 112, 98, 104, 35, 0);
  ctx.stroke();
  return new THREE.CanvasTexture(canvas);
}

export function createCoffeeMug() {
  const group = new THREE.Group();
  group.name = 'Coffee';
  const glaze = new THREE.MeshStandardMaterial({ color: 0x962635, roughness: 0.27 });
  const body = new THREE.Mesh(flutedCeramic(), glaze);
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.037, 0.066, 0),
    new THREE.Vector3(-0.061, 0.067, 0),
    new THREE.Vector3(-0.072, 0.055, 0),
    new THREE.Vector3(-0.069, 0.034, 0),
    new THREE.Vector3(-0.055, 0.019, 0),
    new THREE.Vector3(-0.037, 0.016, 0),
  ]);
  const handle = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.0068, 12), glaze);
  handle.rotation.y = -0.49;
  for (const mesh of [body, handle]) {
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  const coffee = new THREE.Mesh(
    new THREE.CircleGeometry(0.038, 64),
    new THREE.MeshStandardMaterial({ color: 0x251106, roughness: 0.16 }),
  );
  coffee.rotation.x = -Math.PI / 2;
  coffee.position.y = 0.075;
  coffee.receiveShadow = true;
  group.add(coffee);
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.0402, 0.00085, 8, 72),
    new THREE.MeshStandardMaterial({ color: 0xe6b478, metalness: 0.45, roughness: 0.29 }),
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.082;
  group.add(rim);
  const bounds = new THREE.Box3().setFromObject(group);
  const map = steamTexture();
  const steam = [0, 1].map(() => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
    sprite.scale.set(0.048, 0.1, 1);
    group.add(sprite);
    return sprite;
  });
  function drift(seconds: number) {
    steam.forEach((sprite, i) => {
      const phase = seconds * 1.4 + i * Math.PI;
      sprite.position.set((i - 0.5) * 0.023 + Math.sin(phase) * 0.006, 0.13 + Math.cos(phase) * 0.009, 0);
      sprite.material.rotation = Math.sin(phase) * 0.15;
      sprite.material.opacity = 0.18 + Math.sin(phase + 1.5) * 0.07;
    });
  }
  drift(0);
  return { group, bounds, drift };
}
