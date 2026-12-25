import * as THREE from "three";

export interface MascotLook {
  /** What the bell reflects. */
  room: THREE.Texture;
  bell: string;
  body: string;
}

export interface MascotModel {
  root: THREE.Group;
  /** Call every frame. `look` is -1..1 on each axis, `squash` is 0 at rest. */
  pose(time: number, look: { x: number; y: number }, squash: number, happy: boolean): void;
}

/** The Chime mascot: a small round creature wearing a bell, with a clapper for a foot. */
export function createMascot(look: MascotLook): MascotModel {
  const brass = new THREE.MeshStandardMaterial({
    color: look.bell,
    envMap: look.room,
    metalness: 1,
    roughness: 0.24,
    side: THREE.DoubleSide,
  });
  const soot = new THREE.MeshStandardMaterial({ color: look.body, metalness: 0, roughness: 0.5 });
  const glow = new THREE.MeshBasicMaterial({ color: 0xfff4d2, toneMapped: false });

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D = body) => {
    const result = new THREE.Mesh(geometry, material);
    result.castShadow = true;
    parent.add(result);
    return result;
  };

  mesh(new THREE.SphereGeometry(0.5, 48, 32), soot).scale.set(1, 0.92, 0.95);

  // Bell profile from the crown down to a flared, rolled lip.
  const profile = new THREE.SplineCurve(
    (
      [
        [0, 0.8],
        [0.16, 0.79],
        [0.33, 0.7],
        [0.44, 0.52],
        [0.49, 0.32],
        [0.56, 0.17],
        [0.7, 0.07],
        [0.71, 0.03],
        [0.66, 0.02],
        [0.52, 0.1],
      ] as const
    ).map(([x, y]) => new THREE.Vector2(x, y)),
  ).getPoints(60);
  profile[0]!.x = 0;
  const hat = new THREE.Group();
  hat.position.y = 0.06;
  hat.rotation.x = -0.16;
  body.add(hat);
  mesh(new THREE.LatheGeometry(profile, 64), brass, hat);
  // One turned ridge above the lip, the way a cast bell is finished.
  const ridge = mesh(new THREE.TorusGeometry(0.515, 0.012, 10, 72), brass, hat);
  ridge.rotation.x = Math.PI / 2;
  ridge.position.y = 0.25;
  const loop = mesh(new THREE.TorusGeometry(0.1, 0.034, 14, 32), brass, hat);
  loop.position.y = 0.88;

  const face = new THREE.Group();
  body.add(face);
  const eyes = [-1, 1].map((side) => {
    const eye = mesh(new THREE.SphereGeometry(0.075, 24, 16), glow, face);
    eye.castShadow = false;
    eye.position.set(side * 0.17, -0.1, 0.455);
    return eye;
  });

  const clapper = new THREE.Group();
  clapper.position.y = -0.42;
  body.add(clapper);
  mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.2, 10), brass, clapper).position.y = -0.08;
  mesh(new THREE.SphereGeometry(0.115, 28, 20), brass, clapper).position.y = -0.24;

  const hands = [-1, 1].map((side) => {
    const hand = mesh(new THREE.SphereGeometry(0.105, 24, 18), soot);
    hand.position.set(side * 0.66, -0.2, 0.2);
    hand.scale.set(0.9, 1.15, 0.9);
    hand.rotation.z = side * 0.5;
    return hand;
  });

  return {
    root,
    pose(time, look, squash, happy) {
      body.scale.set(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5);
      body.rotation.y = look.x * 0.5;
      body.rotation.x = -look.y * 0.28;
      face.position.x = look.x * 0.05;
      face.position.y = look.y * 0.05;
      const blink = time % 3.7 < 0.13 ? 0.1 : 1;
      for (const eye of eyes) eye.scale.set(happy ? 1.25 : 1, (happy ? 0.45 : 1.45) * blink, 0.5);
      clapper.rotation.z = Math.sin(time * 3.1) * 0.22;
      hands.forEach((hand, i) => {
        hand.position.y = (happy ? 0.12 : -0.2) + Math.sin(time * (happy ? 13 : 2.3) + i * 1.4) * 0.05;
      });
    },
  };
}
