import * as THREE from 'three';
import { QUALITY_TIERS, type QualityTier } from '../quality';
const maxDrops = QUALITY_TIERS.high.finaleDrops;
const maxSnow = QUALITY_TIERS.high.finaleSnow;
const STEP = 0.1;

export const createParticles = (
  effectsGroup: THREE.Group,
  dummy: THREE.Object3D,
  root: HTMLElement,
) => {
  const dropGeometry = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0, 0.24),
      new THREE.Vector2(0.018, 0.18),
      new THREE.Vector2(0.025, 0.1),
      new THREE.Vector2(0.065, -0.02),
      new THREE.Vector2(0.078, -0.13),
      new THREE.Vector2(0.052, -0.21),
      new THREE.Vector2(0, -0.25),
    ],
    6,
  );
  const dropMaterial = new THREE.MeshBasicMaterial({
    color: 0xff1838,
    transparent: true,
    opacity: 0.82,
  });
  const rain = new THREE.InstancedMesh(dropGeometry, dropMaterial, maxDrops);
  rain.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  rain.visible = false;
  rain.frustumCulled = false;
  effectsGroup.add(rain);

  const snowGeometry = new THREE.SphereGeometry(0.042, 6, 4);
  const snowMaterial = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      varying vec3 vSnowLocal;
      varying vec3 vSnowNormal;
      varying vec3 vSnowWorld;
      void main() {
        vec4 instancePosition = instanceMatrix * vec4(position, 1.0);
        vec4 worldPosition = modelMatrix * instancePosition;
        vSnowLocal = position;
        vSnowNormal = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        vSnowWorld = worldPosition.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec3 vSnowLocal;
      varying vec3 vSnowNormal;
      varying vec3 vSnowWorld;
      void main() {
        float edge = pow(1.0 - abs(vSnowNormal.z), 1.7);
        float checker = mod(floor((vSnowLocal.x + 0.2) * 44.0) + floor((vSnowLocal.y + 0.2) * 44.0), 2.0);
        float flashWave = sin(uTime * 7.5 + vSnowWorld.x * 3.1 + vSnowWorld.y * 1.7);
        float flash = smoothstep(0.72, 0.98, flashWave);
        vec3 black = mix(vec3(0.006, 0.005, 0.009), vec3(0.34, 0.28, 0.4), edge * 0.78);
        vec3 checked = mix(vec3(0.015), vec3(0.92), checker);
        vec3 color = mix(black, checked, flash * 0.88);
        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
  const snow = new THREE.InstancedMesh(snowGeometry, snowMaterial, maxSnow);
  snow.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  snow.visible = false;
  snow.frustumCulled = false;
  effectsGroup.add(snow);

  const drops = Array.from({ length: maxDrops }, () => ({
    position: new THREE.Vector3(),
    speed: 0,
    scale: 1,
    tilt: 0,
  }));
  const snowflakes = Array.from({ length: maxSnow }, () => ({
    position: new THREE.Vector3(),
    baseX: 0,
    speed: 0,
    scale: 1,
    sway: 0,
    swayRate: 0,
    phase: 0,
    spin: 0,
  }));
  let rainAccumulator = 0;
  let snowAccumulator = 0;
  const resetDrop = (drop: (typeof drops)[number], initial = false) => {
    drop.position.set(
      (Math.random() - 0.5) * 5.4,
      initial ? -2.4 + Math.random() * 6.4 : 3.3 + Math.random() * 2.5,
      (Math.random() - 0.5) * 2.5,
    );
    drop.speed = 4.2 + Math.random() * 4.5;
    drop.scale = 0.65 + Math.random() * 0.75;
    drop.tilt = -0.28 + Math.random() * 0.34;
  };
  drops.forEach((drop) => resetDrop(drop, true));
  const resetSnow = (flake: (typeof snowflakes)[number], initial = false) => {
    flake.position.set(
      (Math.random() - 0.5) * 6.2,
      initial ? -2.8 + Math.random() * 7.2 : 3.4 + Math.random() * 2.8,
      (Math.random() - 0.5) * 2.8,
    );
    flake.baseX = flake.position.x;
    flake.speed = 0.8 + Math.random() * 2.1;
    flake.scale = 0.45 + Math.random() * 1.5;
    flake.sway = 0.16 + Math.random() * 0.42;
    flake.swayRate = 0.75 + Math.random() * 1.4;
    flake.phase = Math.random() * Math.PI * 2;
    flake.spin = (Math.random() - 0.5) * 2.6;
  };
  snowflakes.forEach((flake) => resetSnow(flake, true));
  const stop = () => {
    rain.visible = false;
    snow.visible = false;
  };
  const start = () => {
    if (Math.random() < 0.64) {
      snow.visible = false;
      rain.visible = true;
      rainAccumulator = STEP;
      return 2.2 + Math.random() * 2;
    }
    rain.visible = false;
    snow.visible = true;
    snowAccumulator = STEP;
    return 2.8 + Math.random() * 2.2;
  };
  const update = (safeDelta: number, sceneTime: number) => {
    if (rain.visible) {
      rainAccumulator = Math.min(rainAccumulator + safeDelta, STEP * 2);
      while (rainAccumulator >= STEP) {
        rainAccumulator -= STEP;
        for (let index = 0; index < rain.count; index += 1) {
          const drop = drops[index];
          drop.position.y -= drop.speed * STEP;
          drop.position.x -= STEP * 0.5;
          if (drop.position.y < -2.65) resetDrop(drop);
          dummy.position.copy(drop.position);
          dummy.rotation.set(drop.tilt, 0, 0.16);
          dummy.scale.setScalar(drop.scale * 0.58);
          dummy.updateMatrix();
          rain.setMatrixAt(index, dummy.matrix);
        }
        rain.instanceMatrix.needsUpdate = true;
        root.style.setProperty(
          '--final-chaos',
          String(0.56 + Math.random() * 0.2),
        );
      }
    }
    if (snow.visible) {
      snowMaterial.uniforms.uTime.value = sceneTime;
      snowAccumulator = Math.min(snowAccumulator + safeDelta, STEP * 2);
      while (snowAccumulator >= STEP) {
        snowAccumulator -= STEP;
        for (let index = 0; index < snow.count; index += 1) {
          const flake = snowflakes[index];
          flake.position.y -= flake.speed * STEP;
          flake.position.x =
            flake.baseX +
            Math.sin(sceneTime * flake.swayRate + flake.phase) * flake.sway;
          if (flake.position.y < -2.8) resetSnow(flake);
          dummy.position.copy(flake.position);
          dummy.rotation.set(
            sceneTime * flake.spin + index,
            sceneTime * flake.spin * 0.7,
            index * 0.31,
          );
          dummy.scale.setScalar(flake.scale);
          dummy.updateMatrix();
          snow.setMatrixAt(index, dummy.matrix);
        }
        snow.instanceMatrix.needsUpdate = true;
        root.style.setProperty(
          '--final-chaos',
          String(0.48 + Math.random() * 0.24),
        );
      }
    }
  };
  return {
    start,
    stop,
    update,
    get raining() {
      return rain.visible;
    },
    get snowing() {
      return snow.visible;
    },
    setQuality: (quality: QualityTier) => {
      rain.count = quality.finaleDrops;
      snow.count = quality.finaleSnow;
    },
    dispose: () => {
      rain.removeFromParent();
      snow.removeFromParent();
      rain.dispose();
      snow.dispose();
      dropGeometry.dispose();
      dropMaterial.dispose();
      snowGeometry.dispose();
      snowMaterial.dispose();
    },
  };
};
