import * as THREE from "three";
import { createMascot } from "./mascot-model.ts";
import { onStrike, prefersReducedMotion, strike, TOOLS } from "./sound.ts";

interface Tube {
  pivot: THREE.Group;
  foot: THREE.Object3D;
  length: number;
  angleX: number;
  angleZ: number;
  velocityX: number;
  velocityZ: number;
}

interface Ripple {
  mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  age: number;
  strength: number;
}

const RADIUS = 0.17;

/** Tall light panels in a tinted room: on a cylinder these become the long vertical glints of polished pipe. */
function studioEnvironment(renderer: THREE.WebGLRenderer, tint: string): THREE.Texture {
  const room = new THREE.Scene();
  room.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(20, 32, 16),
      new THREE.MeshBasicMaterial({ color: tint, side: THREE.BackSide }),
    ),
  );
  const panel = (x: number, z: number, width: number, brightness: number) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(width, 26),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(brightness, brightness, brightness * 0.94),
        side: THREE.DoubleSide,
      }),
    );
    mesh.position.set(x, 0, z);
    mesh.lookAt(0, 0, 0);
    room.add(mesh);
  };
  panel(-9, 9, 5, 7);
  panel(11, 5, 2, 5);
  panel(3, 13, 0.9, 3);
  panel(8, 11, 4, 0.05);
  panel(-14, 0, 5, 0.05);

  const generator = new THREE.PMREMGenerator(renderer);
  const texture = generator.fromScene(room, 0.015).texture;
  generator.dispose();
  return texture;
}

function tubeGeometry(length: number): THREE.LatheGeometry {
  const inner = RADIUS * 0.78;
  const lip = 0.014;
  const profile = [
    [inner, 0],
    [RADIUS - lip, 0],
    [RADIUS, -lip],
    [RADIUS, -length + lip],
    [RADIUS - lip, -length],
    [inner, -length],
    [inner, 0],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.LatheGeometry(profile, 56);
}

/**
 * Mounts the wind chimes. `labels` are real DOM buttons, one per tube, that this moves to hang
 * under each tube every frame, so the tubes stay clickable and focusable without a mouse.
 */
export function mountChimes(host: HTMLElement, labels: HTMLElement[], mascotButton: HTMLElement): () => void {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  host.append(renderer.domElement);

  const styles = getComputedStyle(document.documentElement);
  const token = (name: string) => styles.getPropertyValue(name).trim();

  const scene = new THREE.Scene();
  scene.environment = studioEnvironment(renderer, token("--tube-room"));
  // Chime gets a warm room of its own, so its bell stays warm next to the cool steel.
  const warmRoom = studioEnvironment(renderer, token("--bell-room"));
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 60);

  const sun = new THREE.DirectionalLight(0xf3f5ff, 2.2);
  sun.position.set(-5, 5, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 9;
  sun.shadow.blurSamples = 20;
  sun.shadow.bias = -0.0005;
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 7, bottom: -7, near: 1, far: 30 });
  scene.add(sun);

  const wall = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 40),
    new THREE.ShadowMaterial({ color: 0x000000, opacity: Number(token("--shadow")) }),
  );
  wall.position.z = -1.5;
  wall.receiveShadow = true;
  scene.add(wall);

  const steel = new THREE.MeshStandardMaterial({
    color: token("--tube"),
    metalness: 1,
    roughness: 0.23,
    side: THREE.DoubleSide,
  });
  const cord = new THREE.MeshStandardMaterial({ color: token("--cord"), roughness: 0.9 });

  const rig = new THREE.Group();
  scene.add(rig);
  const tubes: Tube[] = TOOLS.map((_, i) => {
    const length = 1.55 + i * 0.44;
    const pivot = new THREE.Group();
    const body = new THREE.Mesh(tubeGeometry(length), steel);
    body.castShadow = true;
    body.position.y = -1;
    const string = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 3, 6), cord);
    string.position.y = 0.4;
    string.castShadow = true;
    const foot = new THREE.Object3D();
    foot.position.y = -1 - length;
    pivot.add(body, string, foot);
    rig.add(pivot);
    return { pivot, foot, length, angleX: 0, angleZ: 0, velocityX: 0, velocityZ: 0 };
  });

  const mascot = createMascot({ room: warmRoom, bell: token("--bell"), body: token("--body") });
  scene.add(mascot.root);
  const home = new THREE.Vector3();
  const target = new THREE.Vector3();
  const velocity = new THREE.Vector3();
  const look = { x: 0, y: 0 };
  const lookTarget = { x: 0, y: 0 };
  let visitUntil = 0;
  let happyUntil = 0;
  let squash = 0;
  let squashVelocity = 0;
  let spin = 0;

  const reduced = prefersReducedMotion();
  let spacing = 0.8;
  let viewWidth = 1;
  let narrow = false;
  let placed = false;
  let viewHeight = 1;
  let labelInsets = labels.map(() => 0);

  const resize = () => {
    viewWidth = host.clientWidth;
    viewHeight = host.clientHeight;
    if (viewWidth === 0 || viewHeight === 0) return;
    renderer.setSize(viewWidth, viewHeight);
    labelInsets = labels.map((label) => label.offsetWidth / 2 + 4);
    camera.aspect = viewWidth / viewHeight;
    narrow = viewWidth < 760;
    // Pull back on a phone until the whole set fits above the headline.
    camera.position.set(0, 0, narrow ? 17 : 12);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(); // labels are projected before the first render would do this
    const worldHeight = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const worldWidth = worldHeight * camera.aspect;
    spacing = narrow ? worldWidth / 7.3 : Math.min(0.98, worldWidth / 11.5);
    rig.position.y = worldHeight / 2 + (narrow ? 0.12 : 0.5);
    rig.scale.y = narrow ? 0.88 : 1;
    rig.position.x = narrow ? 0 : worldWidth / 2 - spacing * 3.25;
    tubes.forEach((tube, i) => {
      tube.pivot.position.x = (i - 2.5) * spacing;
    });
    home.set(narrow ? -worldWidth * 0.23 : rig.position.x - spacing * 1.42, narrow ? 0.48 : -1.15, 1.1);
    mascot.root.scale.setScalar(narrow ? 0.78 : (0.92 * spacing) / 0.98);
    target.copy(home);
    if (!placed || reduced) mascot.root.position.copy(home);
    if (!placed && !reduced) mascot.root.position.y += 4; // drops in from above
    placed = true;
  };

  const push = (index: number, force: number, direction = 1) => {
    const tube = tubes[index]!;
    const scale = reduced ? 0.12 : 1;
    tube.velocityX += -0.55 * force * scale;
    tube.velocityZ += 0.5 * force * direction * scale;
  };

  const ripple = token("--ripple");
  const ripples: Ripple[] = [];
  const ringGeometry = new THREE.RingGeometry(0.9955, 1, 160);
  const world = new THREE.Vector3();

  const stopListening = onStrike((index, force) => {
    push(index, force, Math.random() > 0.5 ? 1 : -1);
    const now = performance.now();
    happyUntil = now + 1300;
    labels[index]?.animate([{ opacity: 1 }, { opacity: 0.72 }], { duration: 1400, easing: "ease-out" });
    if (reduced) return;
    tubes[index]!.foot.getWorldPosition(world);
    // The mascot darts under whichever tube just rang, clear of its label, then drifts home.
    // On a phone the headline sits right below, so it only leans that way.
    if (narrow) target.set(home.x + (world.x - home.x) * 0.12, home.y + 0.12, home.z);
    else target.set(world.x - 0.35, Math.max(world.y - 1.35, -1.9), home.z);
    visitUntil = now + 950;
    squashVelocity += 2.6 * force;
    // A run of soft notes gets one faint ring each, so they don't pile up into noise.
    for (let i = 0; i < (force > 0.9 ? 2 : 1); i++) {
      const mesh = new THREE.Mesh(
        ringGeometry,
        new THREE.MeshBasicMaterial({ color: ripple, transparent: true, opacity: 0 }),
      );
      mesh.position.set(world.x, world.y + tubes[index]!.length / 2, -1.2);
      mesh.scale.setScalar(0.001);
      scene.add(mesh);
      ripples.push({ mesh, age: -i * 0.16, strength: 0.6 * force ** 2 });
    }
  });

  // Brushing the pointer across the tubes knocks each one it passes, harder the faster it moves.
  let lastX: number | null = null;
  let lastTime = 0;
  const projected = new THREE.Vector3();
  const footOnScreen = (tube: Tube) => {
    tube.foot.getWorldPosition(projected).project(camera);
    return { x: ((projected.x + 1) / 2) * viewWidth, y: ((1 - projected.y) / 2) * viewHeight };
  };
  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType === "touch") return;
    const bounds = host.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    const y = event.clientY - bounds.top;
    if (lastX !== null && event.timeStamp - lastTime < 120) {
      const speed = (x - lastX) / Math.max(1, event.timeStamp - lastTime);
      tubes.forEach((tube, i) => {
        const foot = footOnScreen(tube);
        const crossed = (lastX! < foot.x && x >= foot.x) || (lastX! > foot.x && x <= foot.x);
        if (crossed && y < foot.y) {
          const force = Math.min(1, Math.abs(speed) * 0.45);
          if (force > 0.12) strike(i, force);
          push(i, force * 0.6, Math.sign(speed));
        }
      });
    }
    lastX = x;
    lastTime = event.timeStamp;
    projected.copy(mascot.root.position).project(camera);
    lookTarget.x = THREE.MathUtils.clamp(((x / viewWidth) * 2 - 1 - projected.x) * 1.4, -1, 1);
    lookTarget.y = THREE.MathUtils.clamp((1 - (y / viewHeight) * 2 - projected.y) * 1.4, -1, 1);
  };
  const onGreet = () => {
    happyUntil = performance.now() + 1800;
    if (!reduced) {
      spin = Math.PI * 2;
      squashVelocity += 4;
    }
    TOOLS.forEach((_, i) => greeting.push(window.setTimeout(() => strike(i, 0.5), 350 + i * 85)));
  };
  const greeting: number[] = [];
  mascotButton.addEventListener("click", onGreet);
  const surface = host.parentElement ?? host;
  surface.addEventListener("pointermove", onPointerMove);

  let lastScroll = scrollY;
  let frame = 0;
  let visible = true;
  let previous = performance.now();

  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    // A frame timestamp can predate `previous` after a slow first frame; a negative step would blow up the springs.
    const dt = Math.min(0.033, Math.max(0, (now - previous) / 1000));
    previous = now;
    const time = now / 1000;
    const scrolled = scrollY - lastScroll;
    lastScroll = scrollY;

    const maxSwing = narrow ? 0.022 : 0.05; // short of hitting the next tube
    tubes.forEach((tube, i) => {
      const stiffness = 26 / tube.length; // short pendulums swing faster
      const breeze = reduced ? 0 : Math.sin(time * 0.7 + i * 0.55) * 0.055 + Math.sin(time * 1.7 + i * 1.3) * 0.025;
      if (!reduced) tube.velocityX += THREE.MathUtils.clamp(scrolled * 0.0025, -0.12, 0.12);
      tube.velocityZ += (-stiffness * tube.angleZ + breeze - tube.velocityZ * 1.05) * dt;
      tube.velocityX += (-stiffness * tube.angleX + breeze * 0.7 - tube.velocityX * 1.05) * dt;
      tube.angleZ = THREE.MathUtils.clamp(tube.angleZ + tube.velocityZ * dt, -maxSwing, maxSwing);
      tube.angleX = THREE.MathUtils.clamp(tube.angleX + tube.velocityX * dt, -0.3, 0.3);
      tube.pivot.rotation.set(tube.angleX, 0, tube.angleZ);
    });
    rig.updateMatrixWorld();

    tubes.forEach((tube, i) => {
      const foot = footOnScreen(tube);
      const x = THREE.MathUtils.clamp(foot.x, labelInsets[i]!, viewWidth - labelInsets[i]!);
      labels[i]!.style.transform = `translate(${x.toFixed(1)}px, ${foot.y.toFixed(1)}px) translateX(-50%)`;
    });

    if (now > visitUntil) target.copy(home);
    const position = mascot.root.position;
    if (!reduced) {
      velocity.addScaledVector(world.copy(target).sub(position), 46 * dt).multiplyScalar(Math.exp(-9 * dt));
      position.addScaledVector(velocity, dt);
      squashVelocity += (-190 * squash - 13 * squashVelocity) * dt;
      squash = THREE.MathUtils.clamp(squash + squashVelocity * dt, -0.22, 0.28);
      spin = Math.max(0, spin - spin * 4.5 * dt - 0.4 * dt);
      const ease = 1 - Math.exp(-7 * dt);
      look.x += (lookTarget.x - look.x) * ease;
      look.y += (lookTarget.y - look.y) * ease;
      mascot.root.rotation.set(
        0,
        spin,
        THREE.MathUtils.clamp(-velocity.x * 0.06, -0.3, 0.3) + Math.sin(time * 1.1) * 0.05,
      );
    }
    // Hover on the model, not the position, so it never fights the spring above.
    mascot.pose(reduced ? 1 : time, look, squash, now < happyUntil);
    const hover = reduced ? 0 : Math.sin(time * 1.6) * 0.09;
    mascot.root.children[0]!.position.y = hover;
    projected.copy(position).project(camera);
    mascotButton.style.transform = `translate(${(((projected.x + 1) / 2) * viewWidth).toFixed(1)}px, ${(((1 - projected.y) / 2) * viewHeight).toFixed(1)}px) translate(-50%, -50%)`;

    for (let i = ripples.length - 1; i >= 0; i--) {
      const ripple = ripples[i]!;
      ripple.age += dt;
      const life = ripple.age / 1.9;
      if (life >= 1) {
        scene.remove(ripple.mesh);
        ripple.mesh.material.dispose();
        ripples.splice(i, 1);
      } else if (life > 0) {
        ripple.mesh.scale.setScalar(0.3 + 5.2 * (1 - (1 - life) ** 3));
        ripple.mesh.material.opacity = ripple.strength * (1 - life) ** 2;
      }
    }
    renderer.render(scene, camera);
  };

  const run = () => {
    cancelAnimationFrame(frame);
    if (visible && !document.hidden) {
      previous = performance.now();
      lastScroll = scrollY;
      frame = requestAnimationFrame(tick);
    }
  };
  const viewObserver = new IntersectionObserver(([entry]) => {
    visible = entry!.isIntersecting;
    run();
  });
  viewObserver.observe(host);
  const sizeObserver = new ResizeObserver(resize);
  sizeObserver.observe(host);
  document.addEventListener("visibilitychange", run);
  resize();
  run();

  // Opening moment: one hand drawn across the whole set, left to right.
  const opening = reduced ? [] : TOOLS.map((_, i) => window.setTimeout(() => strike(i, 0.75), 1500 + i * 170));

  return () => {
    opening.forEach(clearTimeout);
    greeting.forEach(clearTimeout);
    mascotButton.removeEventListener("click", onGreet);
    cancelAnimationFrame(frame);
    stopListening();
    viewObserver.disconnect();
    sizeObserver.disconnect();
    document.removeEventListener("visibilitychange", run);
    surface.removeEventListener("pointermove", onPointerMove);
    scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry.dispose();
      (object.material as THREE.Material).dispose();
    });
    scene.environment?.dispose();
    warmRoom.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  };
}
