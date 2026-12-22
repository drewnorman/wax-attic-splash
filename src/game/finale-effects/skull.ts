import * as THREE from 'three';
import { skullVertexShader, skullFragmentShader } from '../shaders';

const createSkullMaterial = (shadow = 0) =>
  new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uWarp: { value: 0.055 },
      uHeat: { value: 0 },
      uGlitch: { value: 0 },
      uGlitchSeed: { value: 0 },
      uFinalMorph: { value: 0 },
      uTear: { value: 0 },
      uTexture: { value: null as THREE.Texture | null },
      uKeyDirection: { value: new THREE.Vector3(-0.42, 0.62, 0.86) },
      uKeyIntensity: { value: 1.34 },
      uFillIntensity: { value: 0.46 },
      uRimIntensity: { value: 0.82 },
      uSpecular: { value: 0.7 },
      uOpacity: { value: 1 },
      uShadow: { value: shadow },
    },
    vertexShader: skullVertexShader,
    fragmentShader: skullFragmentShader,
    side: THREE.DoubleSide,
    transparent: true,
  });

export const createProceduralSkull = () => {
  const group = new THREE.Group();
  const bone = createSkullMaterial(0);
  const shadow = createSkullMaterial(1);
  const add = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    position: [number, number, number],
    scale: [number, number, number],
    parent: THREE.Object3D = group,
  ) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...position);
    mesh.scale.set(...scale);
    parent.add(mesh);
    return mesh;
  };
  add(
    new THREE.IcosahedronGeometry(1, 2),
    bone,
    [0, 0.28, 0],
    [1.05, 1.18, 0.88],
  );
  add(
    new THREE.IcosahedronGeometry(0.55, 1),
    bone,
    [-0.5, -0.27, 0.05],
    [0.76, 0.9, 0.8],
  );
  add(
    new THREE.IcosahedronGeometry(0.55, 1),
    bone,
    [0.5, -0.27, 0.05],
    [0.76, 0.9, 0.8],
  );
  add(
    new THREE.IcosahedronGeometry(0.22, 1),
    bone,
    [0, -0.08, 0.88],
    [0.7, 1.45, 0.75],
  );
  add(
    new THREE.CircleGeometry(0.28, 8),
    shadow,
    [-0.4, 0.26, 0.79],
    [1.18, 0.9, 1],
  );
  add(
    new THREE.CircleGeometry(0.28, 8),
    shadow,
    [0.4, 0.26, 0.79],
    [1.18, 0.9, 1],
  );
  const nose = add(
    new THREE.CircleGeometry(0.18, 3),
    shadow,
    [0, -0.13, 0.96],
    [0.72, 1, 1],
  );
  nose.rotation.z = Math.PI;
  const jaw = new THREE.Group();
  jaw.position.y = -0.48;
  group.add(jaw);
  const chin = add(
    new THREE.TorusGeometry(0.48, 0.115, 3, 7, Math.PI),
    bone,
    [0, -0.4, 0.36],
    [1.2, 0.82, 0.88],
    jaw,
  );
  chin.rotation.z = Math.PI;
  const leftRamus = add(
    new THREE.BoxGeometry(0.18, 0.72, 0.22),
    bone,
    [-0.52, -0.12, 0.28],
    [1, 1, 1],
    jaw,
  );
  const rightRamus = add(
    new THREE.BoxGeometry(0.18, 0.72, 0.22),
    bone,
    [0.52, -0.12, 0.28],
    [1, 1, 1],
    jaw,
  );
  leftRamus.rotation.z = -0.18;
  rightRamus.rotation.z = 0.18;
  const toothGeometry = new THREE.BoxGeometry(0.115, 0.22, 0.12);
  for (let index = 0; index < 9; index += 1) {
    const x = (index - 4) * 0.125;
    const curve = Math.abs(index - 4) * 0.014;
    const upper = add(
      toothGeometry,
      bone,
      [x, -0.2 - curve, 0.75 - curve],
      [0.9, 1, 1],
    );
    upper.rotation.z = (index - 4) * -0.025;
    const lower = add(
      toothGeometry,
      bone,
      [x, -0.48 + curve, 0.75 - curve],
      [0.9, 0.92, 1],
      jaw,
    );
    lower.rotation.z = (index - 4) * 0.025;
  }
  group.userData.materials = [bone, shadow];
  group.scale.setScalar(0.72);
  group.visible = false;
  return group;
};
