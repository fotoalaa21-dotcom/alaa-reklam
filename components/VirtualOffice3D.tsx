import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import {
  applyAvatarAppearanceAndFacePhoto,
  AvatarBodyShape,
  AvatarFaceShape,
  AvatarHairStyle,
  AvatarOutfitStyle,
  getDefaultSkinToneForEmployee,
} from '../utils/avatarFaceMapper';

export type CameraPresetId = 'overview' | 'ceo_suite' | 'office' | 'workshop' | 'lounge' | 'warehouse';
export type NavigationMode = 'orbit' | 'walk';

export interface WalkControlState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  turnLeft: boolean;
  turnRight: boolean;
}

export interface VirtualEmployee3DData {
  id: string;
  name: string;
  role: string;
  department: 'executive' | 'workshop_machines' | 'technology' | 'marketing' | 'finance_hr_support';
  place: 'workspace' | 'workshop_floor' | 'meeting_room' | 'lounge' | 'game_area';
  status: 'working' | 'in_meeting' | 'on_break' | 'standby';
  hairColor: string;
  shirtColor: string;
  machineType?:
    | 'prepress_rip'
    | 'offset_press'
    | 'banner_uv_printer'
    | 'uv_dtf_printer'
    | 'dtf_heatpress'
    | 'plotter_laminator'
    | 'embroidery_machine'
    | 'neon_assembly'
    | 'quality_control'
    | 'procurement'
    | 'laser_cutter'
    | 'cnc_router'
    | 'blacksmith_welding'
    | 'materials_warehouse';
  deskIndex: number;
  liveBubble: string;
  isBusyThinking?: boolean;
  isSpeaking?: boolean;
  needsApproval?: boolean;
  avatarGlbUrl?: string;
  bodyGender?: 'M' | 'F';
  skinTone?: string;
  facePhotoUrl?: string;
  outfitPhotoUrl?: string;
  fullPhotoUrl?: string;
  faceZoom?: number;
  faceOffsetY?: number;
  faceShape?: AvatarFaceShape;
  hairStyle?: AvatarHairStyle;
  outfitStyle?: AvatarOutfitStyle;
  bodyShape?: AvatarBodyShape;
  lipColor?: string;
  showGlasses?: boolean;
  showEarrings?: boolean;
  employeeType?: 'ai_agent' | 'human' | 'ceo';
}

export interface MaterialStock3DItem {
  id: string;
  nameAr: string;
  qty: number;
  minQty: number;
  unit: string;
}

export interface WalkTeleportTarget {
  x: number;
  z: number;
  yaw?: number;
  nonce: number;
}

interface VirtualOffice3DProps {
  employees: VirtualEmployee3DData[];
  activeOrdersCount: number;
  selectedEmployeeId: string | null;
  cameraPreset: CameraPresetId;
  cameraPresetNonce: number;
  focusEmployeeNonce: number;
  navigationMode: NavigationMode;
  walkControlRef: React.MutableRefObject<WalkControlState>;
  walkTeleportTarget?: WalkTeleportTarget | null;
  onWalkPositionChange?: (pos: { x: number; z: number; yaw: number }) => void;
  materials: MaterialStock3DItem[];
  showBubbles: boolean;
  enableShadows?: boolean;
  isAr: boolean;
  ceoFacePhotoUrl?: string;
  onSelectEmployee: (employeeId: string) => void;
}

/** Detects low-end / memory-constrained devices where real-time shadows should default off */
export function detectWeak3DDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const cores = typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : 8;
  const mem = typeof (navigator as any).deviceMemory === 'number' ? Number((navigator as any).deviceMemory) : 8;
  const isSmallMobile = typeof window !== 'undefined' && window.innerWidth <= 640 && /Mobi|Android/i.test(navigator.userAgent || '');
  return cores <= 4 || mem <= 4 || isSmallMobile;
}

// Pre-allocated math helpers (zero GC inside animation loop)
const _tmpVec = new THREE.Vector3();
const _targetCamPos = new THREE.Vector3();
const _targetCtrlPos = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _walkFwd = new THREE.Vector3();
const _walkRight = new THREE.Vector3();
const _walkStep = new THREE.Vector3();

// World Coordinates Blueprint (Meters)
// Crown Luxury CEO Main Office Suite: Z in [-20.5, -13.5], X in [-6.5, 6.5]
// North Office & Meeting & Lounge Wing: Z in [-13.5, 0.5], X in [-17, 17]
// Central Glass Corridor: Z = 0.5 (wide open door at X = 0)
// South Printing Press, CNC, Laser, Blacksmith & Materials Hall: Z in [0.5, 15.0], X in [-17, 17]

const CAMERA_PRESETS: Record<CameraPresetId, { pos: [number, number, number]; target: [number, number, number] }> = {
  overview: { pos: [0, 26, 29], target: [0, 0.6, -1.5] },
  ceo_suite: { pos: [0, 6.8, -8.5], target: [0, 1.3, -17.2] },
  office: { pos: [-9, 13.5, 6.5], target: [-8.5, 0.9, -7.2] },
  workshop: { pos: [0, 14.5, 22.5], target: [0, 0.9, 8.2] },
  lounge: { pos: [15, 11.5, 4.5], target: [10.2, 0.9, -6.5] },
  warehouse: { pos: [17, 11.5, 16.5], target: [11.8, 1.1, 8.8] },
};

function getStationTransform(emp: VirtualEmployee3DData, indexInPlace: number): { x: number; z: number; rotY: number } {
  // Meeting room chairs around conference table (X = 1.8, Z = -9.2)
  if (emp.place === 'meeting_room') {
    const meetingSpots: Array<[number, number, number]> = [
      [0.1, -10.9, 0],
      [1.8, -10.9, 0],
      [3.5, -10.9, 0],
      [0.1, -7.5, Math.PI],
      [1.8, -7.5, Math.PI],
      [3.5, -7.5, Math.PI],
      [-0.9, -9.2, Math.PI / 2],
      [4.5, -9.2, -Math.PI / 2],
    ];
    const s = meetingSpots[indexInPlace % meetingSpots.length];
    return { x: s[0], z: s[1], rotY: s[2] };
  }

  // Ping-Pong table in East Lounge (Center X = 10.6, Z = -4.2)
  if (emp.place === 'game_area') {
    const ppSpots: Array<[number, number, number]> = [
      [8.2, -4.2, Math.PI / 2],
      [13.0, -4.2, -Math.PI / 2],
      [10.6, -2.0, Math.PI],
      [10.6, -6.4, 0],
      [8.5, -2.2, Math.PI * 0.75],
      [12.7, -2.2, -Math.PI * 0.75],
    ];
    const s = ppSpots[indexInPlace % ppSpots.length];
    return { x: s[0], z: s[1], rotY: s[2] };
  }

  // Coffee Lounge / Break Area (North-East X in [7.2, 14.2], Z in [-12.2, -8.0])
  if (emp.place === 'lounge') {
    const loungeSpots: Array<[number, number, number]> = [
      [8.6, -10.5, 0.3],
      [11.2, -10.5, -0.3],
      [13.3, -9.2, -Math.PI / 2],
      [8.0, -8.4, Math.PI / 3],
      [10.5, -8.2, 0],
      [12.8, -11.4, -Math.PI / 3],
    ];
    const s = loungeSpots[indexInPlace % loungeSpots.length];
    return { x: s[0], z: s[1], rotY: s[2] };
  }

  // Workshop Floor Machines (South Hall Z in [2.5, 13.5] — All 14 Complete Printing, Embroidery, Neon & Signage Stations!)
  if (emp.place === 'workshop_floor' || emp.department === 'workshop_machines') {
    switch (emp.machineType) {
      case 'prepress_rip':
        return { x: -15.2, z: 5.0, rotY: Math.PI };
      case 'banner_uv_printer':
        return { x: -11.4, z: 5.4, rotY: Math.PI };
      case 'uv_dtf_printer':
        return { x: -7.6, z: 5.4, rotY: Math.PI };
      case 'dtf_heatpress':
        return { x: -3.8, z: 5.4, rotY: Math.PI };
      case 'plotter_laminator':
        return { x: 0.0, z: 5.4, rotY: Math.PI };
      case 'embroidery_machine':
        return { x: 3.8, z: 5.4, rotY: Math.PI };
      case 'neon_assembly':
        return { x: 7.6, z: 5.4, rotY: Math.PI };
      case 'materials_warehouse':
        return { x: 11.4, z: 5.4, rotY: -Math.PI / 2 };
      case 'offset_press':
        return { x: -13.5, z: 12.2, rotY: Math.PI };
      case 'laser_cutter':
        return { x: -8.1, z: 12.2, rotY: Math.PI };
      case 'cnc_router':
        return { x: -2.7, z: 12.2, rotY: Math.PI };
      case 'blacksmith_welding':
        return { x: 2.7, z: 12.2, rotY: Math.PI };
      case 'quality_control':
        return { x: 8.1, z: 12.2, rotY: Math.PI };
      case 'procurement':
        return { x: 13.5, z: 12.2, rotY: Math.PI };
      default:
        return { x: -2 + (indexInPlace % 4) * 3, z: 7.5, rotY: 0 };
    }
  }

  // North Office Desks (West Wing X in [-15.2, -3.2], Z in [-11.5, -1.5])
  const deskMap: Record<string, [number, number, number]> = {
    general_manager: [-14.2, -10.6, 0],
    coo_operations: [-10.8, -10.6, 0],
    accountant_cfo: [-7.4, -10.6, 0],
    legal_counsel: [-4.0, -10.6, 0],
    seo_copywriter: [-13.2, -6.5, 0],
    growth_media_buyer: [-9.2, -6.5, 0],
    video_reels_creator: [-5.2, -6.5, 0],
    web_engineer: [-13.2, -2.7, 0],
    customer_support_sales: [-9.2, -2.7, 0],
    whatsapp_quote_specialist: [-5.2, -2.7, 0],
    delivery_installation_lead: [6.8, 11.4, Math.PI],
  };

  if (deskMap[emp.id]) {
    const [dx, dz, dr] = deskMap[emp.id];
    return { x: dx, z: dz, rotY: dr };
  }

  const col = indexInPlace % 3;
  const row = Math.floor(indexInPlace / 3);
  return { x: -13.0 + col * 3.8, z: -10.5 + row * 3.8, rotY: 0 };
}

// =========================================================================
// Procedural High-Resolution PBR Canvas Textures (Zero External 404s)
// =========================================================================
function createWoodFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#c89e6e';
  ctx.fillRect(0, 0, 512, 512);

  const plankRows = 8;
  const plankH = 512 / plankRows;
  for (let r = 0; r < plankRows; r++) {
    const y = r * plankH;
    const offset = (r % 2) * 128;
    for (let c = -1; c < 3; c++) {
      const x = c * 256 + offset;
      const shade = 188 + ((r * 17 + c * 29) % 24) - 12;
      ctx.fillStyle = `rgb(${shade}, ${Math.round(shade * 0.78)}, ${Math.round(shade * 0.54)})`;
      ctx.fillRect(x + 1, y + 1, 254, plankH - 2);
      ctx.strokeStyle = 'rgba(110, 72, 35, 0.14)';
      ctx.lineWidth = 1;
      for (let g = 0; g < 6; g++) {
        ctx.beginPath();
        ctx.moveTo(x + 2, y + 6 + g * 9);
        ctx.lineTo(x + 252, y + 8 + g * 9);
        ctx.stroke();
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 5);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createLuxuryMarbleTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#181c24';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle tile grid with fine gold inlay lines
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.35)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 128) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  // Organic white & gold marble veins
  for (let v = 0; v < 22; v++) {
    ctx.strokeStyle = v % 3 === 0 ? 'rgba(218, 179, 86, 0.22)' : 'rgba(226, 232, 240, 0.14)';
    ctx.lineWidth = v % 3 === 0 ? 1.8 : 1.1;
    ctx.beginPath();
    let vx = (v * 53) % 512;
    let vy = (v * 31) % 512;
    ctx.moveTo(vx, vy);
    for (let s = 0; s < 6; s++) {
      vx += 45 + ((v * s * 13) % 40) - 20;
      vy += 32 + ((v * s * 19) % 36) - 18;
      ctx.lineTo(vx, vy);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createWorkshopFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#d8dee6';
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = 'rgba(100, 116, 139, 0.22)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 128) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  for (let i = 0; i < 650; i++) {
    const px = (i * 73) % 512;
    const py = (i * 139) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(71,85,105,0.08)';
    ctx.fillRect(px, py, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 4);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function drawLabelCanvas(
  canvas: HTMLCanvasElement,
  title: string,
  subtitle: string,
  statusColor: string,
  isSelected: boolean,
  isSpeaking: boolean,
  needsApproval: boolean,
  facePhotoImg?: HTMLImageElement | null
) {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const r = 22;
  ctx.beginPath();
  ctx.roundRect(10, 10, w - 20, h - 24, r);
  ctx.fillStyle = needsApproval
    ? 'rgba(127, 29, 29, 0.95)'
    : isSelected
    ? 'rgba(24, 24, 27, 0.96)'
    : 'rgba(15, 23, 42, 0.88)';
  ctx.fill();
  ctx.lineWidth = isSelected || isSpeaking || needsApproval ? 5 : 2.5;
  ctx.strokeStyle = needsApproval ? '#fbbf24' : isSpeaking ? '#38bdf8' : isSelected ? '#f97316' : statusColor;
  ctx.stroke();

  // Optional Real Face Circular Portrait on left side of floating nameplate
  if (facePhotoImg && facePhotoImg.complete && facePhotoImg.naturalWidth > 0) {
    const cx = 60;
    const cy = 58;
    const rad = 36;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(facePhotoImg, cx - rad, cy - rad, rad * 2, rad * 2);
    ctx.restore();
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = isSelected ? '#f97316' : statusColor;
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.arc(w - 38, 42, 10, 0, Math.PI * 2);
  ctx.fillStyle = needsApproval ? '#fbbf24' : statusColor;
  ctx.fill();

  const maxCharsTitle = facePhotoImg ? 20 : 26;
  const maxCharsSub = facePhotoImg ? 26 : 36;

  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px Cairo, "Plus Jakarta Sans", sans-serif';
  ctx.fillText(title.slice(0, maxCharsTitle), w - 58, 50);

  ctx.fillStyle = needsApproval ? '#fef08a' : isSpeaking ? '#7dd3fc' : '#e2e8f0';
  ctx.font = '600 21px Cairo, "Plus Jakarta Sans", sans-serif';
  const trimmedSub = subtitle.length > maxCharsSub ? subtitle.slice(0, maxCharsSub - 1) + '…' : subtitle;
  ctx.fillText(trimmedSub, w - 28, 90);
}

function createZoneSignMesh(text: string, bgColor: string, textColor: string, maxAnisotropy: number, width = 5.4): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.roundRect(4, 4, 504, 88, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = textColor;
  ctx.font = 'bold 34px Cairo, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 48);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, 0.95), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.04;
  return mesh;
}

// =========================================================================
// REALISTIC ANATOMICALLY PROPORTIONED 3D HUMAN CHARACTER BUILDER (16+ parts)
// =========================================================================
interface EmployeeRig {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  headGroup: THREE.Group;
  eyelids: THREE.Mesh[];
  mouthMesh: THREE.Mesh;
  haloMesh: THREE.Mesh;
  labelSprite: THREE.Sprite;
  labelCanvas: HTMLCanvasElement;
  labelTex: THREE.CanvasTexture;
  hitbox: THREE.Mesh;
  currentPos: THREE.Vector3;
  targetPos: THREE.Vector3;
  targetRotY: number;
  lastLabelKey: string;
  // Ready Player Me + TalkingHead GLB live swap state
  rpmRoot?: THREE.Object3D | null;
  rpmBaseY?: number;
  rpmMorphMeshes?: THREE.Mesh[];
  rpmHeadBone?: THREE.Object3D | null;
  rpmBones?: {
    head?: THREE.Object3D;
    spine?: THREE.Object3D;
    leftArm?: THREE.Object3D;
    rightArm?: THREE.Object3D;
    leftForeArm?: THREE.Object3D;
    rightForeArm?: THREE.Object3D;
    leftUpLeg?: THREE.Object3D;
    rightUpLeg?: THREE.Object3D;
  };
  loadedGlbUrl?: string;
  loadingGlbUrl?: string;
  appliedAppearanceKey?: string;
  badgePhotoUrl?: string;
  badgePhotoImg?: HTMLImageElement | null;
}

function buildRealisticHumanCharacter(opts: {
  id: string;
  name: string;
  liveBubble: string;
  department: VirtualEmployee3DData['department'] | 'ceo';
  hairColor: string;
  shirtColor: string;
  machineType?: VirtualEmployee3DData['machineType'];
  maxAnisotropy: number;
}): EmployeeRig {
  const { id, name, liveBubble, department, hairColor, shirtColor, machineType, maxAnisotropy } = opts;
  const isFemale = id === 'customer_support_sales' || id === 'whatsapp_quote_specialist';
  const hasBeard =
    id === 'offset_print_operator' ||
    id === 'blacksmith_welder' ||
    id === 'materials_warehouse_master' ||
    id === 'coo_operations' ||
    id === 'delivery_installation_lead' ||
    id === 'ceo_alaa';
  const isExecutiveSuit = department === 'ceo' || department === 'executive' || id === 'accountant_cfo';
  const isWorkshop = department === 'workshop_machines';

  const group = new THREE.Group();
  group.userData.employeeId = id;

  // Natural realistic skin tones varied subtly per person
  const skinPalette = [0xf2c6a0, 0xe8b58e, 0xdca47a, 0xf0c29c, 0xe3af86];
  const hash = id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const skinColor = skinPalette[hash % skinPalette.length];

  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.58, metalness: 0.0 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(shirtColor), roughness: 0.68, metalness: 0.04 });
  const suitJacketMat = new THREE.MeshStandardMaterial({
    color: department === 'ceo' ? 0x111827 : 0x1e293b,
    roughness: 0.55,
    metalness: 0.08,
  });
  const whiteShirtMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5, metalness: 0.0 });
  const tieMat = new THREE.MeshStandardMaterial({
    color: department === 'ceo' ? 0xd97706 : new THREE.Color(shirtColor),
    roughness: 0.3,
    metalness: 0.25,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: department === 'ceo' ? 0x111827 : isWorkshop ? 0x1e3a5f : 0x273449,
    roughness: 0.78,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(hairColor), roughness: 0.48, metalness: 0.12 });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: isWorkshop ? 0x451a03 : 0x18181b,
    roughness: isWorkshop ? 0.65 : 0.28,
    metalness: isWorkshop ? 0.1 : 0.3,
  });
  const beltMat = new THREE.MeshStandardMaterial({ color: 0x292524, roughness: 0.45, metalness: 0.2 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.22, metalness: 0.85 });

  // Ground status halo ring
  const haloGeo = new THREE.RingGeometry(0.42, 0.52, 32);
  const haloMat = new THREE.MeshBasicMaterial({
    color: department === 'ceo' ? 0xeab308 : 0x10b981,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.75,
  });
  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  haloMesh.rotation.x = -Math.PI / 2;
  haloMesh.position.y = 0.03;
  group.add(haloMesh);

  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  // Pelvis / Hips & Belt (y = 0.84)
  const hips = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.24), pantsMat);
  hips.position.y = 0.84;
  hips.castShadow = true;
  bodyPivot.add(hips);

  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.435, 0.05, 0.255), beltMat);
  belt.position.y = 0.91;
  bodyPivot.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.055, 0.03), brassMat);
  buckle.position.set(0, 0.91, 0.13);
  bodyPivot.add(buckle);

  // Articulated 2-segment realistic legs (Thigh + Calf + Shoe/Boot)
  const makeLeg = (xOff: number) => {
    const legGroup = new THREE.Group();
    legGroup.position.set(xOff, 0.82, 0);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.082, 0.40, 12), pantsMat);
    thigh.position.y = -0.20;
    thigh.castShadow = true;
    legGroup.add(thigh);

    const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.064, 0.38, 12), pantsMat);
    calf.position.y = -0.56;
    calf.castShadow = true;
    legGroup.add(calf);

    // Sculpted Shoe / Steel-toe Boot
    const shoeBase = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.09, 0.27), shoeMat);
    shoeBase.position.set(0, -0.77, 0.055);
    shoeBase.castShadow = true;
    legGroup.add(shoeBase);

    const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), shoeMat);
    toeCap.scale.set(1.0, 0.6, 1.0);
    toeCap.position.set(0, -0.775, 0.17);
    legGroup.add(toeCap);

    return legGroup;
  };
  const leftLeg = makeLeg(-0.125);
  const rightLeg = makeLeg(0.125);
  bodyPivot.add(leftLeg, rightLeg);

  // Structured Anatomical Torso (y = 0.92 to 1.46)
  const torsoWidth = isFemale ? 0.38 : 0.46;
  const torsoDepth = isFemale ? 0.22 : 0.25;
  const torso = new THREE.Mesh(
    new THREE.BoxGeometry(torsoWidth, 0.52, torsoDepth),
    isExecutiveSuit ? suitJacketMat : shirtMat
  );
  torso.position.y = 1.18;
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyPivot.add(torso);

  // Rounded realistic shoulders
  for (const sx of [-torsoWidth / 2 - 0.02, torsoWidth / 2 + 0.02]) {
    const shoulderCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.105, 12, 10),
      isExecutiveSuit ? suitJacketMat : shirtMat
    );
    shoulderCap.position.set(sx, 1.38, 0);
    bodyPivot.add(shoulderCap);
  }

  // Clothing Details: Suit Shirt + Tie OR Workshop Apron/Safety Vest
  if (isExecutiveSuit) {
    const shirtFront = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.44, 0.03), whiteShirtMat);
    shirtFront.position.set(0, 1.21, torsoDepth / 2 + 0.005);
    bodyPivot.add(shirtFront);

    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.34, 0.025), tieMat);
    tie.position.set(0, 1.19, torsoDepth / 2 + 0.02);
    bodyPivot.add(tie);

    // Gold pocket square for CEO
    if (department === 'ceo') {
      const pocketSq = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.025, 0.02), brassMat);
      pocketSq.position.set(0.13, 1.29, torsoDepth / 2 + 0.015);
      bodyPivot.add(pocketSq);
    }
  } else if (isWorkshop) {
    // High-vis workshop safety vest / craftsman apron with pocket
    const apronColor = machineType === 'blacksmith_welding' ? 0x78350f : 0xd97706;
    const apronMat = new THREE.MeshStandardMaterial({ color: apronColor, roughness: 0.55, metalness: 0.1 });
    const apron = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.48, 0.04), apronMat);
    apron.position.set(0, 1.12, torsoDepth / 2 + 0.012);
    bodyPivot.add(apron);

    // Reflective safety stripes
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.6 });
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.045, 0.045), stripeMat);
    stripe.position.set(0, 1.18, torsoDepth / 2 + 0.015);
    bodyPivot.add(stripe);
  } else {
    // Smart-casual shirt collar & ID badge lanyard
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.06, 12), whiteShirtMat);
    collar.position.set(0, 1.44, 0);
    bodyPivot.add(collar);
    const idCard = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, 0.015), whiteShirtMat);
    idCard.position.set(0.11, 1.17, torsoDepth / 2 + 0.015);
    bodyPivot.add(idCard);
  }

  // Articulated 2-segment Arms (Upper Arm + Forearm + Wrist + Hand)
  const makeArm = (xOff: number) => {
    const armGroup = new THREE.Group();
    armGroup.position.set(xOff, 1.38, 0);

    const upperArm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.072, 0.064, 0.28, 10),
      isExecutiveSuit ? suitJacketMat : shirtMat
    );
    upperArm.position.y = -0.14;
    upperArm.castShadow = true;
    armGroup.add(upperArm);

    const forearm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.05, 0.26, 10),
      isWorkshop ? skinMat : isExecutiveSuit ? suitJacketMat : shirtMat
    );
    forearm.position.set(0, -0.38, 0.03);
    forearm.rotation.x = -0.18;
    forearm.castShadow = true;
    armGroup.add(forearm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 10), skinMat);
    hand.scale.set(0.9, 1.1, 0.85);
    hand.position.set(0, -0.52, 0.06);
    armGroup.add(hand);

    return armGroup;
  };
  const leftArm = makeArm(-(torsoWidth / 2 + 0.06));
  const rightArm = makeArm(torsoWidth / 2 + 0.06);
  bodyPivot.add(leftArm, rightArm);

  // Realistic Neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.082, 0.14, 12), skinMat);
  neck.position.set(0, 1.49, 0);
  bodyPivot.add(neck);

  // Sculpted Realistic Human Head Group (y = 1.66)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.67, 0);

  // Slightly oval cranium + natural jawline
  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.185, 18, 18), skinMat);
  headMesh.scale.set(0.92, 1.08, 0.98);
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  // Sculpted Nose
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.068, 8), skinMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, -0.015, 0.185);
  headGroup.add(nose);

  // Ears
  for (const ex of [-0.172, 0.172]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), skinMat);
    ear.scale.set(0.5, 1.25, 0.7);
    ear.position.set(ex, -0.01, 0.0);
    headGroup.add(ear);
  }

  // Expressive Eyes (White Sclera + Dark Iris + Blinking Eyelids + Eyebrows)
  const scleraMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const irisMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });
  const browMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(hairColor), roughness: 0.7 });
  const eyelids: THREE.Mesh[] = [];
  for (const ex of [-0.062, 0.062]) {
    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 10), scleraMat);
    sclera.scale.set(1.15, 0.82, 0.6);
    sclera.position.set(ex, 0.025, 0.16);
    headGroup.add(sclera);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), irisMat);
    iris.position.set(ex, 0.025, 0.175);
    headGroup.add(iris);

    const eyelid = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.044, 0.02), skinMat);
    eyelid.position.set(ex, 0.046, 0.172);
    eyelid.scale.y = 0.12;
    headGroup.add(eyelid);
    eyelids.push(eyelid);

    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.013, 0.015), browMat);
    brow.position.set(ex, 0.066, 0.168);
    headGroup.add(brow);
  }

  // TalkingHead Articulated Mouth / Lip-Sync Mesh
  const mouthMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.068, 0.016, 0.018),
    new THREE.MeshStandardMaterial({ color: isFemale ? 0xbe185d : 0x8c4738, roughness: 0.45 })
  );
  mouthMesh.position.set(0, -0.075, 0.168);
  headGroup.add(mouthMesh);

  // Realistic Beard for Craftsmen / CEO / Ops
  if (hasBeard) {
    const beard = new THREE.Mesh(
      new THREE.SphereGeometry(0.175, 14, 12, 0, Math.PI * 2, Math.PI * 0.54, Math.PI * 0.42),
      hairMat
    );
    beard.scale.set(0.95, 1.05, 1.02);
    beard.position.set(0, -0.025, 0.012);
    headGroup.add(beard);
  }

  // Hairstyles / Safety Gear
  if (machineType === 'blacksmith_welding') {
    // Flip-up welding helmet with tinted blue protective glass
    const helmetMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3, metalness: 0.55 });
    const crown = new THREE.Mesh(new THREE.SphereGeometry(0.205, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), helmetMat);
    crown.position.y = 0.03;
    headGroup.add(crown);
    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.11, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.1, metalness: 0.8, emissive: 0x0284c7, emissiveIntensity: 0.35 })
    );
    visor.position.set(0, 0.13, 0.17);
    visor.rotation.x = -0.35;
    headGroup.add(visor);
  } else {
    // Layered realistic hair cap
    const hairTop = new THREE.Mesh(
      new THREE.SphereGeometry(0.198, 16, 14, 0, Math.PI * 2, 0, Math.PI * 0.58),
      hairMat
    );
    hairTop.scale.set(0.95, 1.04, 1.02);
    hairTop.position.set(0, 0.035, -0.01);
    headGroup.add(hairTop);

    // Side/back hair volume
    const hairBack = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, isFemale ? 0.32 : 0.14, 0.16),
      hairMat
    );
    hairBack.position.set(0, isFemale ? -0.06 : 0.02, -0.105);
    headGroup.add(hairBack);

    // Safety goggles resting on forehead for Laser/CNC operators
    if (machineType === 'laser_cutter' || machineType === 'cnc_router') {
      const goggleLens = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.055, 0.04),
        new THREE.MeshStandardMaterial({
          color: machineType === 'laser_cutter' ? 0x10b981 : 0x38bdf8,
          roughness: 0.12,
          metalness: 0.6,
        })
      );
      goggleLens.position.set(0, 0.125, 0.165);
      headGroup.add(goggleLens);
    }
  }

  bodyPivot.add(headGroup);

  // Floating Arabic/Turkish Name & Live Status Sprite
  const labelCanvas = document.createElement('canvas');
  labelCanvas.width = 512;
  labelCanvas.height = 124;
  drawLabelCanvas(
    labelCanvas,
    name,
    liveBubble,
    department === 'ceo' ? '#eab308' : '#10b981',
    false,
    false,
    false
  );
  const labelTex = new THREE.CanvasTexture(labelCanvas);
  labelTex.colorSpace = THREE.SRGBColorSpace;
  labelTex.anisotropy = maxAnisotropy;
  const labelMat = new THREE.SpriteMaterial({ map: labelTex, transparent: true, depthTest: true });
  const labelSprite = new THREE.Sprite(labelMat);
  labelSprite.position.set(0, 2.38, 0);
  labelSprite.scale.set(2.35, 0.58, 1);
  labelSprite.renderOrder = 12;
  group.add(labelSprite);

  // Invisible collision cylinder for fast raycasting
  const hitbox = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.55, 2.1, 10),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitbox.position.y = 1.05;
  hitbox.userData.employeeId = id;
  group.add(hitbox);

  return {
    group,
    bodyPivot,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    headGroup,
    eyelids,
    mouthMesh,
    haloMesh,
    labelSprite,
    labelCanvas,
    labelTex,
    hitbox,
    currentPos: new THREE.Vector3(),
    targetPos: new THREE.Vector3(),
    targetRotY: 0,
    lastLabelKey: '',
    rpmRoot: null,
    rpmMorphMeshes: [],
    rpmHeadBone: null,
    loadedGlbUrl: '',
    loadingGlbUrl: '',
  };
}

// =========================================================================
// LUXURY MAIN CEO OFFICE SUITE (👑 المكتب الرئيسي الفخم — CEO علاء)
// =========================================================================
function buildLuxuryCeoOffice3D(maxAnisotropy: number, isAr: boolean): THREE.Group {
  const g = new THREE.Group();
  // Positioned at Crown North Center: X in [-6.5, 6.5], Z in [-20.5, -13.6]
  g.position.set(0, 0, -17.0);

  const marbleTex = createLuxuryMarbleTexture(maxAnisotropy);
  const marbleFloor = new THREE.Mesh(
    new THREE.BoxGeometry(13.0, 0.14, 7.0),
    new THREE.MeshStandardMaterial({ map: marbleTex, roughness: 0.18, metalness: 0.22 })
  );
  marbleFloor.position.y = 0.07;
  marbleFloor.receiveShadow = true;
  g.add(marbleFloor);

  // Gold floor trim border
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.22, metalness: 0.9 });
  const walnutMat = new THREE.MeshStandardMaterial({ color: 0x3b2314, roughness: 0.34, metalness: 0.1 });
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.42, metalness: 0.08 });
  const cognacLeatherMat = new THREE.MeshStandardMaterial({ color: 0x7c3f18, roughness: 0.48, metalness: 0.05 });

  // Plush Executive Emerald & Gold Carpet under the CEO Desk
  const carpet = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 0.03, 4.4),
    new THREE.MeshStandardMaterial({ color: 0x064e3b, roughness: 0.92, metalness: 0.0 })
  );
  carpet.position.set(0, 0.155, -0.2);
  carpet.receiveShadow = true;
  g.add(carpet);

  const carpetBorder = new THREE.Mesh(new THREE.BoxGeometry(7.0, 0.025, 4.6), goldMat);
  carpetBorder.position.set(0, 0.15, -0.2);
  g.add(carpetBorder);

  // Dark Architectural Back Wall & Side Walls with Walnut Slats + Gold Trim (Tagged for Auto-Cutaway on 360° Orbit!)
  const darkWallMat = new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.6, metalness: 0.1 });
  const ceoNorthWallGroup = new THREE.Group();
  ceoNorthWallGroup.userData.cutawaySide = 'ceo_north';

  const backWall = new THREE.Mesh(new THREE.BoxGeometry(13.2, 3.2, 0.3), darkWallMat);
  backWall.position.set(0, 1.6, -3.5);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  ceoNorthWallGroup.add(backWall);

  // Vertical Walnut Acoustic Slats behind CEO chair
  for (let i = -8; i <= 8; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.8, 0.08), walnutMat);
    slat.position.set(i * 0.32, 1.6, -3.32);
    ceoNorthWallGroup.add(slat);
  }

  // Side walls (Left & Right) tagged for Auto-Cutaway
  const ceoWestWall = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.2, 7.0), darkWallMat);
  ceoWestWall.position.set(-6.5, 1.6, 0);
  ceoWestWall.castShadow = true;
  ceoWestWall.userData.cutawaySide = 'ceo_west';
  g.add(ceoWestWall);

  const ceoEastWall = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.2, 7.0), darkWallMat);
  ceoEastWall.position.set(6.5, 1.6, 0);
  ceoEastWall.castShadow = true;
  ceoEastWall.userData.cutawaySide = 'ceo_east';
  g.add(ceoEastWall);

  // Front Luxury Tinted Glass Wall with Gold Frame & Wide Central Double-Door Entrance
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xfef3c7,
    roughness: 0.08,
    metalness: 0.1,
    transparent: true,
    opacity: 0.25,
    depthWrite: false,
  });
  for (const gx of [-4.4, 4.4]) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.9, 0.1), glassMat);
    panel.position.set(gx, 1.55, 3.45);
    g.add(panel);
    const topGold = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.12, 0.18), goldMat);
    topGold.position.set(gx, 3.05, 3.45);
    g.add(topGold);
  }
  // Gold doorway arch frame
  const archTop = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.18, 0.24), goldMat);
  archTop.position.set(0, 3.05, 3.45);
  g.add(archTop);

  // Illuminated Gold Crest Wall Sign: "ALAA REKLAM — CEO SUITE"
  const crestCanvas = document.createElement('canvas');
  crestCanvas.width = 768;
  crestCanvas.height = 160;
  const ctx = crestCanvas.getContext('2d')!;
  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, 768, 160);
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 752, 144);
  ctx.fillStyle = '#fbbf24';
  ctx.font = 'bold 46px Cairo, "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('👑 ALAA REKLAM • CEO', 384, 68);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 30px Cairo, sans-serif';
  ctx.fillText(isAr ? 'المكتب الرئيسي — المدير التنفيذي علاء' : 'Yönetim Kurulu Başkanı Ofisi', 384, 122);
  const crestTex = new THREE.CanvasTexture(crestCanvas);
  crestTex.colorSpace = THREE.SRGBColorSpace;
  crestTex.anisotropy = maxAnisotropy;
  const crestMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(4.4, 0.92),
    new THREE.MeshBasicMaterial({ map: crestTex })
  );
  crestMesh.position.set(0, 2.42, -3.26);
  ceoNorthWallGroup.add(crestMesh);
  g.add(ceoNorthWallGroup);

  // GRAND WALNUT & GOLD CEO EXECUTIVE DESK
  const deskGroup = new THREE.Group();
  deskGroup.position.set(0, 0.14, -0.55);

  const deskTop = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.12, 1.55), walnutMat);
  deskTop.position.y = 0.8;
  deskTop.castShadow = true;
  deskTop.receiveShadow = true;
  deskGroup.add(deskTop);

  // Gold edge trim around desk
  const deskTrim = new THREE.Mesh(new THREE.BoxGeometry(3.86, 0.04, 1.6), goldMat);
  deskTrim.position.y = 0.78;
  deskGroup.add(deskTrim);

  // Sculpted front modesty panel with gold ribs
  const modesty = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.74, 0.12), walnutMat);
  modesty.position.set(0, 0.37, 0.62);
  modesty.castShadow = true;
  deskGroup.add(modesty);

  for (const gx of [-1.2, 0, 1.2]) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.68, 0.15), goldMat);
    rib.position.set(gx, 0.37, 0.63);
    deskGroup.add(rib);
  }

  for (const px of [-1.62, 1.62]) {
    const pedestal = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.76, 1.38), walnutMat);
    pedestal.position.set(px, 0.38, 0);
    pedestal.castShadow = true;
    deskGroup.add(pedestal);
  }

  // Leather desk blotter + Curved Ultrawide Executive Monitor + Brass Banker's Lamp
  const blotter = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.02, 0.65), leatherMat);
  blotter.position.set(0, 0.87, -0.15);
  deskGroup.add(blotter);

  const monitorStand = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.25, 0.16), goldMat);
  monitorStand.position.set(-0.2, 0.96, 0.28);
  deskGroup.add(monitorStand);

  const ultrawide = new THREE.Mesh(
    new THREE.BoxGeometry(1.45, 0.56, 0.06),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15, metalness: 0.5 })
  );
  ultrawide.position.set(-0.2, 1.22, 0.28);
  ultrawide.castShadow = true;
  deskGroup.add(ultrawide);

  const monitorScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(1.36, 0.48),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.55, roughness: 0.2 })
  );
  monitorScreen.position.set(-0.2, 1.22, 0.245);
  monitorScreen.rotation.y = Math.PI;
  deskGroup.add(monitorScreen);

  // Brass Executive Lamp with warm accent light
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.06, 14), goldMat);
  lampBase.position.set(1.38, 0.89, 0.25);
  deskGroup.add(lampBase);
  const lampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.42, 10), goldMat);
  lampStem.position.set(1.38, 1.1, 0.25);
  deskGroup.add(lampStem);
  const lampShade = new THREE.Mesh(
    new THREE.ConeGeometry(0.22, 0.18, 14),
    new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xf59e0b, emissiveIntensity: 0.9 })
  );
  lampShade.position.set(1.38, 1.32, 0.25);
  deskGroup.add(lampShade);

  // Golden CEO Nameplate on front edge
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.12, 0.12), goldMat);
  plate.position.set(0.65, 0.92, 0.56);
  deskGroup.add(plate);

  g.add(deskGroup);

  // HIGH-BACK EXECUTIVE BLACK LEATHER CAPTAIN CHAIR (behind desk)
  const chair = new THREE.Group();
  chair.position.set(0, 0.14, -1.85);
  const cSeat = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.13, 0.72), leatherMat);
  cSeat.position.y = 0.5;
  cSeat.castShadow = true;
  chair.add(cSeat);
  const cBack = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.96, 0.14), leatherMat);
  cBack.position.set(0, 0.98, -0.32);
  cBack.castShadow = true;
  chair.add(cBack);
  const cGoldTrim = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.06, 0.16), goldMat);
  cGoldTrim.position.set(0, 1.48, -0.32);
  chair.add(cGoldTrim);
  const cPole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.46, 10), goldMat);
  cPole.position.y = 0.23;
  chair.add(cPole);
  g.add(chair);

  // 2 Luxury Cognac Leather Guest Chairs in front of CEO Desk
  for (const gx of [-1.15, 1.15]) {
    const gc = new THREE.Group();
    gc.position.set(gx, 0.14, 1.35);
    const gs = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.12, 0.62), cognacLeatherMat);
    gs.position.y = 0.46;
    gs.castShadow = true;
    gc.add(gs);
    const gb = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.56, 0.12), cognacLeatherMat);
    gb.position.set(0, 0.76, 0.26);
    gb.castShadow = true;
    gc.add(gb);
    g.add(gc);
  }

  // VIP Reception Leather Sofa & White Marble Coffee Table (East inside CEO Suite)
  const sofa = new THREE.Group();
  sofa.position.set(4.65, 0.14, -0.4);
  const sBase = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.46, 3.2), leatherMat);
  sBase.position.y = 0.23;
  sBase.castShadow = true;
  sofa.add(sBase);
  const sBack = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.58, 3.2), leatherMat);
  sBack.position.set(0.45, 0.72, 0);
  sofa.add(sBack);
  const coffeeTable = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 0.42, 1.8),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.15, metalness: 0.15 })
  );
  coffeeTable.position.set(-1.35, 0.21, 0);
  coffeeTable.castShadow = true;
  sofa.add(coffeeTable);
  g.add(sofa);

  // Executive Walnut Trophy & Print Samples Cabinet (West inside CEO Suite)
  const cabinet = new THREE.Group();
  cabinet.position.set(-5.7, 0.14, -0.4);
  const cabBody = new THREE.Mesh(new THREE.BoxGeometry(0.75, 2.35, 3.6), walnutMat);
  cabBody.position.y = 1.18;
  cabBody.castShadow = true;
  cabinet.add(cabBody);
  // Gold print awards on shelf
  for (let a = 0; a < 4; a++) {
    const trophy = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.34, 10), goldMat);
    trophy.position.set(0.28, 1.55, -1.1 + a * 0.72);
    cabinet.add(trophy);
  }
  g.add(cabinet);

  // Warm Executive Chandelier Glow PointLight
  const ceoGlow = new THREE.PointLight(0xffe4b5, 2.2, 14, 1.8);
  ceoGlow.position.set(0, 3.0, -0.5);
  g.add(ceoGlow);

  return g;
}

// =========================================================================
// Composite 3D Office Furniture & Workshop Machinery Builders
// =========================================================================
interface AnimatedMachineRefs {
  offsetRollers: THREE.Mesh[];
  offsetBeacon: THREE.MeshStandardMaterial | null;
  uvCarriage: THREE.Group | null;
  uvGlowLight: THREE.MeshStandardMaterial | null;
  uvFlatbedGantry: THREE.Group | null;
  uvFlatbedLed: THREE.MeshStandardMaterial | null;
  dtfCarriage: THREE.Group | null;
  dtfPressPlaten: THREE.Group | null;
  plotterHead: THREE.Group | null;
  embroideryNeedle: THREE.Group | null;
  neonGlowMesh: THREE.MeshStandardMaterial | null;
  laserGantry: THREE.Group | null;
  laserHead: THREE.Group | null;
  laserBeam: THREE.Mesh | null;
  laserSpark: THREE.Mesh | null;
  cncBridge: THREE.Group | null;
  cncSpindle: THREE.Group | null;
  weldArcLight: THREE.PointLight | null;
  weldSparks: THREE.Group | null;
  pingPongBall: THREE.Mesh | null;
}

function buildOfficeDesk3D(x: number, z: number, accentColor: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const topMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.38, metalness: 0.05 });
  const legMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.65 });
  const screenMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15, metalness: 0.4 });
  const glowMat = new THREE.MeshStandardMaterial({ color: accentColor, emissive: accentColor, emissiveIntensity: 0.55, roughness: 0.2 });

  const top = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.08, 1.15), topMat);
  top.position.y = 0.76;
  top.castShadow = true;
  top.receiveShadow = true;
  g.add(top);

  for (const lx of [-1.02, 1.02]) {
    for (const lz of [-0.46, 0.46]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.74, 0.07), legMat);
      leg.position.set(lx, 0.37, lz);
      leg.castShadow = true;
      g.add(leg);
    }
  }

  const stand = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.25, 0.12), legMat);
  stand.position.set(0, 0.92, 0.28);
  g.add(stand);

  const monitor = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.52, 0.05), screenMat);
  monitor.position.set(0, 1.14, 0.28);
  monitor.castShadow = true;
  g.add(monitor);

  const screenFace = new THREE.Mesh(new THREE.PlaneGeometry(0.87, 0.44), glowMat);
  screenFace.position.set(0, 1.14, 0.25);
  screenFace.rotation.y = Math.PI;
  g.add(screenFace);

  const kb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.025, 0.16), screenMat);
  kb.position.set(-0.08, 0.815, -0.14);
  g.add(kb);

  const chairMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75 });
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.09, 0.54), chairMat);
  seat.position.set(0, 0.46, -0.78);
  seat.castShadow = true;
  g.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.62, 0.08), chairMat);
  back.position.set(0, 0.78, -1.03);
  back.castShadow = true;
  g.add(back);
  const basePole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.42, 8), legMat);
  basePole.position.set(0, 0.22, -0.78);
  g.add(basePole);

  return g;
}

function buildOffsetPress3D(x: number, z: number, refs: AnimatedMachineRefs): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const chassisMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.72 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.22, metalness: 0.88 });
  const paperMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.9, metalness: 0.0 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.65, 2.1), chassisMat);
  base.position.y = 0.325;
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  const cmykColors = [0x06b6d4, 0xec4899, 0xeab308, 0x18181b];
  cmykColors.forEach((col, i) => {
    const tx = -1.5 + i * 1.0;
    const tower = new THREE.Mesh(
      new THREE.BoxGeometry(0.76, 1.35, 1.85),
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.48, metalness: 0.55 })
    );
    tower.position.set(tx, 1.3, 0);
    tower.castShadow = true;
    g.add(tower);

    const inkCap = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.22, 1.75),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.3, metalness: 0.25 })
    );
    inkCap.position.set(tx, 2.08, 0);
    g.add(inkCap);

    const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 1.94, 16), steelMat);
    roller.rotation.x = Math.PI / 2;
    roller.position.set(tx, 1.05, 0);
    g.add(roller);
    refs.offsetRollers.push(roller);
  });

  const feederPaper = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.72, 1.35), paperMat);
  feederPaper.position.set(-2.35, 1.0, 0);
  feederPaper.castShadow = true;
  g.add(feederPaper);

  const deliveryPaper = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.55, 1.35), paperMat);
  deliveryPaper.position.set(2.35, 0.92, 0);
  deliveryPaper.castShadow = true;
  g.add(deliveryPaper);

  const beaconMat = new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 0.9, roughness: 0.2 });
  refs.offsetBeacon = beaconMat;
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.26, 12), beaconMat);
  beacon.position.set(2.2, 2.25, 0.7);
  g.add(beacon);

  return g;
}

function buildBannerUVPrinter3D(x: number, z: number, refs: AnimatedMachineRefs): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.45 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.65 });
  const rollMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, metalness: 0.0 });

  for (const sx of [-2.2, 2.2]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.15, 1.4), darkMat);
    leg.position.set(sx, 0.575, 0);
    leg.castShadow = true;
    g.add(leg);
  }

  const bed = new THREE.Mesh(new THREE.BoxGeometry(4.9, 0.24, 1.35), bodyMat);
  bed.position.set(0, 1.12, 0);
  bed.castShadow = true;
  bed.receiveShadow = true;
  g.add(bed);

  const gantry = new THREE.Mesh(new THREE.BoxGeometry(4.9, 0.34, 0.36), darkMat);
  gantry.position.set(0, 1.62, -0.1);
  gantry.castShadow = true;
  g.add(gantry);

  const mediaRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 4.1, 16), rollMat);
  mediaRoll.rotation.z = Math.PI / 2;
  mediaRoll.position.set(0, 0.55, -0.78);
  g.add(mediaRoll);

  const bannerSheet = new THREE.Mesh(
    new THREE.BoxGeometry(3.8, 0.03, 1.55),
    new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45, metalness: 0.05 })
  );
  bannerSheet.position.set(0, 1.25, 0.32);
  g.add(bannerSheet);

  const carriage = new THREE.Group();
  carriage.position.set(0, 1.44, 0.04);
  const headBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.64, 0.36, 0.46),
    new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.3, metalness: 0.5 })
  );
  headBox.castShadow = true;
  carriage.add(headBox);

  const uvGlowMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x818cf8, emissiveIntensity: 1.6, roughness: 0.1 });
  refs.uvGlowLight = uvGlowMat;
  const uvBar = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.06, 0.34), uvGlowMat);
  uvBar.position.y = -0.19;
  carriage.add(uvBar);

  refs.uvCarriage = carriage;
  g.add(carriage);

  return g;
}

function buildLaserCutter3D(x: number, z: number, refs: AnimatedMachineRefs): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.6 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.35 });
  const bedMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8, metalness: 0.5 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.92, 2.2), bodyMat);
  base.position.y = 0.46;
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.44, 0.12, 2.24), trimMat);
  stripe.position.y = 0.82;
  g.add(stripe);

  const bed = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.06, 1.7), bedMat);
  bed.position.y = 0.94;
  g.add(bed);

  const acrylic = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 0.04, 1.25),
    new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.12, metalness: 0.05 })
  );
  acrylic.position.set(-0.1, 0.99, 0);
  g.add(acrylic);

  const railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.25, metalness: 0.85 });
  for (const rz of [-0.95, 0.95]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.08, 0.08), railMat);
    rail.position.set(0, 1.15, rz);
    g.add(rail);
  }

  const gantry = new THREE.Group();
  gantry.position.set(0, 1.22, 0);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 1.98), railMat);
  gantry.add(bar);

  const head = new THREE.Group();
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.04, 0.24, 12), trimMat);
  nozzle.position.y = -0.06;
  head.add(nozzle);

  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.014, 0.014, 0.26, 8),
    new THREE.MeshBasicMaterial({ color: 0xff2244 })
  );
  beam.position.y = -0.22;
  head.add(beam);

  const spark = new THREE.Mesh(
    new THREE.SphereGeometry(0.065, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xfef08a })
  );
  spark.position.y = -0.24;
  head.add(spark);

  gantry.add(head);
  g.add(gantry);

  refs.laserGantry = gantry;
  refs.laserHead = head;
  refs.laserBeam = beam;
  refs.laserSpark = spark;

  return g;
}

function buildCNCRouter3D(x: number, z: number, refs: AnimatedMachineRefs): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const frameMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.42, metalness: 0.6 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.25, metalness: 0.85 });
  const alucobondMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.28, metalness: 0.72 });

  const bed = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.78, 2.4), frameMat);
  bed.position.y = 0.39;
  bed.castShadow = true;
  bed.receiveShadow = true;
  g.add(bed);

  const sheet = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.06, 1.95), alucobondMat);
  sheet.position.y = 0.82;
  g.add(sheet);

  const bridge = new THREE.Group();
  bridge.position.set(0, 1.32, 0);
  const beam = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 2.55), steelMat);
  beam.castShadow = true;
  bridge.add(beam);

  for (const sz of [-1.22, 1.22]) {
    const riser = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.7, 0.14), frameMat);
    riser.position.set(0, -0.32, sz);
    bridge.add(riser);
  }

  const spindle = new THREE.Group();
  const motor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.14, 0.56, 14),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.3, metalness: 0.75 })
  );
  motor.position.y = -0.14;
  spindle.add(motor);
  const bit = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.26, 10), steelMat);
  bit.rotation.x = Math.PI;
  bit.position.y = -0.5;
  spindle.add(bit);

  bridge.add(spindle);
  g.add(bridge);

  refs.cncBridge = bridge;
  refs.cncSpindle = spindle;
  return g;
}

function buildBlacksmithBay3D(x: number, z: number, refs: AnimatedMachineRefs): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const ironMat = new THREE.MeshStandardMaterial({ color: 0x3f3f46, roughness: 0.65, metalness: 0.75 });
  const rustPrimerMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.55, metalness: 0.35 });
  const tankMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.35, metalness: 0.5 });

  const tableTop = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.12, 1.85), ironMat);
  tableTop.position.y = 0.86;
  tableTop.castShadow = true;
  tableTop.receiveShadow = true;
  g.add(tableTop);

  for (const lx of [-1.55, 1.55]) {
    for (const lz of [-0.75, 0.75]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.84, 0.1), ironMat);
      leg.position.set(lx, 0.42, lz);
      leg.castShadow = true;
      g.add(leg);
    }
  }

  const frameBars: Array<[number, number, number, number, number]> = [
    [0, 0.98, -0.55, 2.7, 0.08],
    [0, 0.98, 0.55, 2.7, 0.08],
    [-1.3, 0.98, 0, 0.08, 1.18],
    [0, 0.98, 0, 0.08, 1.18],
    [1.3, 0.98, 0, 0.08, 1.18],
  ];
  frameBars.forEach(([bx, by, bz, bw, bd]) => {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.08, bd), rustPrimerMat);
    bar.position.set(bx, by, bz);
    g.add(bar);
  });

  const migBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.65, 0.78, 0.55),
    new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.38, metalness: 0.4 })
  );
  migBox.position.set(2.25, 0.39, -0.45);
  migBox.castShadow = true;
  g.add(migBox);

  const gasTank = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.38, 14), tankMat);
  gasTank.position.set(2.3, 0.69, 0.25);
  gasTank.castShadow = true;
  g.add(gasTank);

  const weldLight = new THREE.PointLight(0x38bdf8, 0, 7, 2);
  weldLight.position.set(0.3, 1.25, 0.2);
  g.add(weldLight);

  const sparksGroup = new THREE.Group();
  sparksGroup.position.set(0.3, 1.06, 0.2);
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
  for (let i = 0; i < 8; i++) {
    const sp = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 6), sparkMat);
    sp.position.set(Math.cos(i * 1.1) * 0.22, (i % 3) * 0.12, Math.sin(i * 1.3) * 0.22);
    sparksGroup.add(sp);
  }
  g.add(sparksGroup);

  refs.weldArcLight = weldLight;
  refs.weldSparks = sparksGroup;
  return g;
}

function buildPrepressStation3D(x: number, z: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const desk = buildOfficeDesk3D(0, 0, 0x06b6d4);
  desk.rotation.y = Math.PI;
  g.add(desk);

  const tableMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.5 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.78, 1.0), tableMat);
  base.position.set(2.1, 0.39, 0);
  base.castShadow = true;
  g.add(base);

  const lightSurface = new THREE.Mesh(
    new THREE.BoxGeometry(1.36, 0.04, 0.86),
    new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe0f2fe, emissiveIntensity: 0.75, roughness: 0.15 })
  );
  lightSurface.position.set(2.1, 0.8, 0);
  g.add(lightSurface);

  return g;
}

// NEW MACHINE 1: UV FLATBED + UV-DTF AB FILM PRINTER (طابعة UV المسطحة والـ UV-DTF للهدايا والستيكر البارز)
function buildUvDtfFlatbed3D(x: number, z: number, refs: AnimatedMachineRefs): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const frameMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.72 });
  const bedMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.25, metalness: 0.8 });
  const violetMat = new THREE.MeshStandardMaterial({ color: 0x7c3aed, roughness: 0.32, metalness: 0.45 });
  const acrylicSheetMat = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.14, metalness: 0.15 });

  // Heavy industrial vacuum flatbed table
  const base = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.85, 2.1), frameMat);
  base.position.y = 0.425;
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  const vacuumTop = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.08, 1.85), bedMat);
  vacuumTop.position.y = 0.89;
  g.add(vacuumTop);

  // Acrylic gift & crystal sticker sheet on bed
  const sheet = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.03, 1.15), acrylicSheetMat);
  sheet.position.set(0, 0.945, 0);
  g.add(sheet);

  // Side rails
  for (const sz of [-0.95, 0.95]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.12, 0.1), violetMat);
    rail.position.set(0, 0.96, sz);
    g.add(rail);
  }

  // Animated UV-LED Gantry Bridge
  const gantry = new THREE.Group();
  gantry.position.set(0, 1.24, 0);
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 2.25), frameMat);
  bridge.castShadow = true;
  gantry.add(bridge);
  const accentStrip = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.08, 2.27), violetMat);
  accentStrip.position.y = 0.14;
  gantry.add(accentStrip);

  const uvLedMat = new THREE.MeshStandardMaterial({
    color: 0xa855f7,
    emissive: 0x9333ea,
    emissiveIntensity: 0.25,
    roughness: 0.2,
  });
  const uvBar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.07, 1.75), uvLedMat);
  uvBar.position.set(0, -0.18, 0);
  gantry.add(uvBar);
  g.add(gantry);

  // UV-DTF AB Film Dual Feeder Rollers at rear
  const filmMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.4, metalness: 0.1 });
  const rollA = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.4, 14), filmMat);
  rollA.rotation.z = Math.PI / 2;
  rollA.position.set(-0.6, 1.12, -1.18);
  g.add(rollA);

  // CMYK+W+Varnish Ink Tanks on right side
  [0x06b6d4, 0xec4899, 0xeab308, 0x111827, 0xf8fafc, 0xa855f7].forEach((c, idx) => {
    const tank = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.32, 0.14),
      new THREE.MeshStandardMaterial({ color: c, roughness: 0.25 })
    );
    tank.position.set(1.55, 1.1, -0.5 + idx * 0.2);
    g.add(tank);
  });

  refs.uvFlatbedGantry = gantry;
  refs.uvFlatbedLed = uvLedMat;
  return g;
}

// NEW MACHINE 2: DTF TEXTILE PRINTER + POWDER SHAKER + HYDRAULIC T-SHIRT HEAT PRESS (خط DTF للأقمشة والمكبس الحراري)
function buildDtfHeatpress3D(x: number, z: number, refs: AnimatedMachineRefs): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.38, metalness: 0.65 });
  const orangeMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.35, metalness: 0.35 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.25, metalness: 0.85 });
  const filmMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.1 });

  // Left: DTF 60cm CMYK+White Roll Printer + Powder Shaker Oven
  const printerStand = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.85, 1.15), bodyMat);
  printerStand.position.set(-0.9, 0.425, -0.15);
  printerStand.castShadow = true;
  g.add(printerStand);

  const printerHood = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.48, 0.95), bodyMat);
  printerHood.position.set(-0.9, 1.09, -0.15);
  g.add(printerHood);

  const printerStripe = new THREE.Mesh(new THREE.BoxGeometry(2.07, 0.09, 0.97), orangeMat);
  printerStripe.position.set(-0.9, 1.28, -0.15);
  g.add(printerStripe);

  // Moving DTF Printhead Carriage
  const dtfCarriage = new THREE.Group();
  dtfCarriage.position.set(-0.9, 1.08, 0.28);
  const headBox = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 0.16), orangeMat);
  dtfCarriage.add(headBox);
  g.add(dtfCarriage);

  // Printed DTF PET film cascading into curing tunnel
  const filmSheet = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.72), filmMat);
  filmSheet.position.set(-0.9, 0.82, 0.56);
  filmSheet.rotation.x = -0.65;
  g.add(filmSheet);

  // Right: Industrial Dual-Station Heat Press for T-Shirts & Caps
  const pressTable = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.82, 1.25), bodyMat);
  pressTable.position.set(1.15, 0.41, 0);
  pressTable.castShadow = true;
  g.add(pressTable);

  // T-shirt on lower heat pad
  const shirtPad = new THREE.Mesh(
    new THREE.BoxGeometry(0.86, 0.06, 0.76),
    new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.85 })
  );
  shirtPad.position.set(1.15, 0.86, 0.08);
  g.add(shirtPad);

  const pressArm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.72, 0.18), steelMat);
  pressArm.position.set(1.15, 1.18, -0.45);
  g.add(pressArm);

  // Animated Upper Heat Platen
  const platenGroup = new THREE.Group();
  platenGroup.position.set(1.15, 1.28, 0.08);
  const topPlaten = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.12, 0.78), orangeMat);
  topPlaten.castShadow = true;
  platenGroup.add(topPlaten);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.45, 10), steelMat);
  handle.rotation.z = Math.PI / 2;
  handle.position.set(0, 0.14, 0.36);
  platenGroup.add(handle);
  g.add(platenGroup);

  refs.dtfCarriage = dtfCarriage;
  refs.dtfPressPlaten = platenGroup;
  return g;
}

// NEW MACHINE 3: VINYL CUTTING PLOTTER + ROLL LAMINATOR (كتر بلوتر قص الفينيل والستيكر + ماكينة السلفان الحراري)
function buildPlotterLaminator3D(x: number, z: number, refs: AnimatedMachineRefs): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const frameMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.7 });
  const tealMat = new THREE.MeshStandardMaterial({ color: 0x0d9488, roughness: 0.32, metalness: 0.4 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.3, metalness: 0.4 });
  const vinylMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.25, metalness: 0.1 });

  // Left: Precision Vinyl Cutting Plotter (160cm)
  for (const lx of [-1.75, -0.25]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.92, 0.65), frameMat);
    leg.position.set(lx, 0.46, 0);
    leg.castShadow = true;
    g.add(leg);
  }
  const plotterBeam = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.26, 0.42), frameMat);
  plotterBeam.position.set(-1.0, 1.02, 0);
  plotterBeam.castShadow = true;
  g.add(plotterBeam);

  const vinylRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.45, 14), vinylMat);
  vinylRoll.rotation.z = Math.PI / 2;
  vinylRoll.position.set(-1.0, 0.72, -0.25);
  g.add(vinylRoll);

  const vinylSheet = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 0.75), vinylMat);
  vinylSheet.position.set(-1.0, 0.94, 0.28);
  vinylSheet.rotation.x = -0.55;
  g.add(vinylSheet);

  const plotterHead = new THREE.Group();
  plotterHead.position.set(-1.0, 1.14, 0.18);
  const bladeCarriage = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.16), redMat);
  plotterHead.add(bladeCarriage);
  g.add(plotterHead);

  // Right: Industrial Hot/Cold Roll Laminator (160cm)
  const lamBase = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.95, 0.82), frameMat);
  lamBase.position.set(1.05, 0.475, 0);
  lamBase.castShadow = true;
  g.add(lamBase);
  const lamAccent = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.14, 0.84), tealMat);
  lamAccent.position.set(1.05, 0.96, 0);
  g.add(lamAccent);
  const siliconeRoller = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.11, 1.45, 16),
    new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.42 })
  );
  siliconeRoller.rotation.z = Math.PI / 2;
  siliconeRoller.position.set(1.05, 1.12, 0);
  g.add(siliconeRoller);

  refs.plotterHead = plotterHead;
  return g;
}

// NEW MACHINE 4: MULTI-HEAD AUTOMATIC EMBROIDERY MACHINE (ماكينة التطريز الآلي لليونيفورم والقبعات)
function buildEmbroideryMachine3D(x: number, z: number, refs: AnimatedMachineRefs): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.7 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.3, metalness: 0.5 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.2, metalness: 0.9 });

  const table = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.85, 1.1), bodyMat);
  table.position.y = 0.425;
  table.castShadow = true;
  g.add(table);

  const bridge = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.65, 0.35), redMat);
  bridge.position.set(0, 1.2, -0.25);
  bridge.castShadow = true;
  g.add(bridge);

  const needleGroup = new THREE.Group();
  needleGroup.position.set(0, 1.05, 0.15);
  const needleBar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.22, 0.08), steelMat);
  needleGroup.add(needleBar);
  g.add(needleGroup);

  // Spool racks on top
  for (let s = -3; s <= 3; s++) {
    const spool = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 0.18, 10),
      new THREE.MeshStandardMaterial({ color: s % 2 === 0 ? 0x38bdf8 : 0xf43f5e, roughness: 0.3 })
    );
    spool.position.set(s * 0.28, 1.62, -0.25);
    g.add(spool);
  }

  refs.embroideryNeedle = needleGroup;
  return g;
}

// NEW MACHINE 5: LED NEON FLEX ASSEMBLY BENCH (طاولة تشكيل وتجميع النيون المرن اللوحات المضيئة)
function buildNeonBench3D(x: number, z: number, refs: AnimatedMachineRefs): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const benchMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.4 });
  const topMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.2, metalness: 0.2 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.82, 1.1), benchMat);
  base.position.y = 0.41;
  base.castShadow = true;
  g.add(base);

  const matTop = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.06, 0.95), topMat);
  matTop.position.y = 0.85;
  g.add(matTop);

  const neonMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 1.6,
    roughness: 0.15,
  });
  const neonSign = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.04, 0.55), neonMat);
  neonSign.position.set(0, 0.9, 0);
  g.add(neonSign);

  refs.neonGlowMesh = neonMat;
  return g;
}

// NEW MACHINE 6: QUALITY CONTROL & PACKAGING INSPECTION STATION (طاولة الفحص النهائي والتغليف الفاخر)
function buildQcStation3D(x: number, z: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const table = buildOfficeDesk3D(0, 0, 0x10b981);
  table.rotation.y = Math.PI;
  g.add(table);

  const boxMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.85 });
  const giftBox = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.42, 0.55), boxMat);
  giftBox.position.set(0, 0.98, 0);
  giftBox.castShadow = true;
  g.add(giftBox);

  return g;
}

// NEW MACHINE 7: PROCUREMENT & SUPPLIER DESK (مكتب المشتريات وإدارة الموردين والمخزون)
function buildProcurementDesk3D(x: number, z: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const desk = buildOfficeDesk3D(0, 0, 0x6366f1);
  desk.rotation.y = Math.PI;
  g.add(desk);

  return g;
}

function buildMaterialsWarehouse3D(x: number, z: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const rackMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.45, metalness: 0.65 });
  const beamMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45, metalness: 0.35 });

  for (let r = 0; r < 2; r++) {
    const rz = -2.2 + r * 4.4;
    for (const px of [-1.6, 1.6]) {
      for (const pz of [-0.55, 0.55]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.8, 0.1), rackMat);
        post.position.set(px, 1.4, rz + pz);
        post.castShadow = true;
        g.add(post);
      }
    }
    for (const sy of [0.85, 1.75, 2.65]) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.08, 1.18), beamMat);
      shelf.position.set(0, sy, rz);
      g.add(shelf);
    }

    const paperStack = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.55, 0.85),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 })
    );
    paperStack.position.set(-0.85, 1.18, rz);
    paperStack.castShadow = true;
    g.add(paperStack);

    const acrylicStack = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 0.42, 0.85),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.15, metalness: 0.1 })
    );
    acrylicStack.position.set(0.7, 1.12, rz);
    g.add(acrylicStack);

    const rollColors = [0xfef08a, 0xf87171, 0xffffff];
    rollColors.forEach((rc, idx) => {
      const roll = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.16, 1.1, 12),
        new THREE.MeshStandardMaterial({ color: rc, roughness: 0.6 })
      );
      roll.rotation.z = Math.PI / 2;
      roll.position.set(-0.9 + idx * 0.9, 1.96, rz);
      g.add(roll);
    });

    const boxMat = new THREE.MeshStandardMaterial({ color: 0xc2956b, roughness: 0.88 });
    for (let b = 0; b < 3; b++) {
      const carton = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.55, 0.72), boxMat);
      carton.position.set(-1.0 + b * 1.0, 2.96, rz);
      carton.castShadow = true;
      g.add(carton);
    }
  }

  return g;
}

function buildPingPongTable3D(x: number, z: number, refs: AnimatedMachineRefs): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const tableMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.35, metalness: 0.1 });
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const legMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.65 });

  const top = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.08, 1.75), tableMat);
  top.position.y = 0.78;
  top.castShadow = true;
  top.receiveShadow = true;
  g.add(top);

  const centerLine = new THREE.Mesh(new THREE.BoxGeometry(2.96, 0.01, 0.03), lineMat);
  centerLine.position.y = 0.825;
  g.add(centerLine);

  const net = new THREE.Mesh(
    new THREE.BoxGeometry(0.03, 0.18, 1.82),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.9, transparent: true, opacity: 0.85 })
  );
  net.position.y = 0.91;
  g.add(net);

  for (const lx of [-1.25, 1.25]) {
    for (const lz of [-0.68, 0.68]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.74, 0.08), legMat);
      leg.position.set(lx, 0.37, lz);
      g.add(leg);
    }
  }

  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 12, 12),
    new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xf97316, emissiveIntensity: 0.35, roughness: 0.25 })
  );
  ball.position.set(0, 1.08, 0);
  g.add(ball);
  refs.pingPongBall = ball;

  return g;
}

function buildMeetingRoomFurniture3D(x: number, z: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.42, metalness: 0.08 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.7 });

  const table = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.1, 1.9), woodMat);
  table.position.y = 0.76;
  table.castShadow = true;
  table.receiveShadow = true;
  g.add(table);

  for (const lx of [-1.5, 1.5]) {
    const ped = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.72, 1.0), metalMat);
    ped.position.set(lx, 0.36, 0);
    g.add(ped);
  }

  const tv = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 1.25, 2.2),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: 0x1e40af, emissiveIntensity: 0.45, roughness: 0.15 })
  );
  tv.position.set(3.25, 1.85, 0);
  g.add(tv);

  return g;
}

function buildCoffeeLounge3D(x: number, z: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const counterMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.5 });
  const topMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.25, metalness: 0.1 });
  const sofaMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.85 });

  const bar = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.95, 0.85), counterMat);
  bar.position.set(0, 0.475, -1.35);
  bar.castShadow = true;
  g.add(bar);

  const barTop = new THREE.Mesh(new THREE.BoxGeometry(3.26, 0.06, 0.92), topMat);
  barTop.position.set(0, 0.97, -1.35);
  g.add(barTop);

  const espresso = new THREE.Mesh(
    new THREE.BoxGeometry(0.65, 0.52, 0.48),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.25, metalness: 0.65 })
  );
  espresso.position.set(-0.7, 1.25, -1.35);
  g.add(espresso);

  const sofaBase = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.44, 0.92), sofaMat);
  sofaBase.position.set(0, 0.22, 1.25);
  sofaBase.castShadow = true;
  g.add(sofaBase);
  const sofaBack = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.58, 0.22), sofaMat);
  sofaBack.position.set(0, 0.68, 1.6);
  sofaBack.castShadow = true;
  g.add(sofaBack);

  return g;
}

export const VirtualOffice3D: React.FC<VirtualOffice3DProps> = ({
  employees,
  activeOrdersCount,
  selectedEmployeeId,
  cameraPreset,
  cameraPresetNonce,
  focusEmployeeNonce,
  navigationMode,
  walkControlRef,
  walkTeleportTarget,
  onWalkPositionChange,
  showBubbles,
  enableShadows,
  isAr,
  ceoFacePhotoUrl,
  onSelectEmployee,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const employeesRef = useRef(employees);
  const activeOrdersRef = useRef(activeOrdersCount);
  const selectedIdRef = useRef(selectedEmployeeId);
  const showBubblesRef = useRef(showBubbles);
  const navModeRef = useRef<NavigationMode>(navigationMode);
  const ceoFacePhotoRef = useRef<string | undefined>(ceoFacePhotoUrl);
  const onSelectRef = useRef(onSelectEmployee);
  const onWalkPosRef = useRef(onWalkPositionChange);
  const cameraObjRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererObjRef = useRef<THREE.WebGLRenderer | null>(null);
  const keyLightObjRef = useRef<THREE.DirectionalLight | null>(null);
  const shadowsDisabledByHwRef = useRef<boolean>(false);
  const enableShadowsRef = useRef<boolean>(enableShadows ?? !detectWeak3DDevice());

  const cameraFlyRef = useRef<{ active: boolean; pos: THREE.Vector3; target: THREE.Vector3 }>({
    active: false,
    pos: new THREE.Vector3(...CAMERA_PRESETS.overview.pos),
    target: new THREE.Vector3(...CAMERA_PRESETS.overview.target),
  });

  // First-person Walk Mode state (starts in open central promenade with panoramic sightlines!)
  const walkStateRef = useRef({
    pos: new THREE.Vector3(0, 1.72, -3.2),
    yaw: Math.PI, // Facing South (+Z) towards the Printing Hall & open corridor
    pitch: -0.05,
    targetClickPos: null as THREE.Vector3 | null,
  });

  const rigsMapRef = useRef<Map<string, EmployeeRig>>(new Map());
  const ceoAvatarRef = useRef<EmployeeRig | null>(null);
  const orbitControlsRef = useRef<OrbitControls | null>(null);

  employeesRef.current = employees;
  activeOrdersRef.current = activeOrdersCount;
  selectedIdRef.current = selectedEmployeeId;
  showBubblesRef.current = showBubbles;
  navModeRef.current = navigationMode;
  ceoFacePhotoRef.current = ceoFacePhotoUrl;
  onSelectRef.current = onSelectEmployee;
  onWalkPosRef.current = onWalkPositionChange;
  enableShadowsRef.current = enableShadows ?? !detectWeak3DDevice();

  // Dynamically toggle shadows without rebuilding the WebGL scene
  useEffect(() => {
    const allowShadows = (enableShadows ?? !detectWeak3DDevice()) && !shadowsDisabledByHwRef.current;
    if (rendererObjRef.current) {
      rendererObjRef.current.shadowMap.enabled = allowShadows;
      rendererObjRef.current.shadowMap.needsUpdate = true;
    }
    if (keyLightObjRef.current) {
      keyLightObjRef.current.castShadow = allowShadows;
    }
  }, [enableShadows]);

  // Handle explicit room teleport / mini-map jump while walking
  useEffect(() => {
    if (!walkTeleportTarget) return;
    walkStateRef.current.pos.set(
      THREE.MathUtils.clamp(walkTeleportTarget.x, -15.8, 15.8),
      1.72,
      THREE.MathUtils.clamp(walkTeleportTarget.z, -19.5, 13.8)
    );
    if (typeof walkTeleportTarget.yaw === 'number') {
      walkStateRef.current.yaw = walkTeleportTarget.yaw;
    }
    walkStateRef.current.pitch = -0.05;
    walkStateRef.current.targetClickPos = null;
  }, [walkTeleportTarget]);

  // Handle switching between Orbit 3D and First-Person Walk Mode
  useEffect(() => {
    if (orbitControlsRef.current) {
      orbitControlsRef.current.enabled = navigationMode === 'orbit';
    }
    if (cameraObjRef.current) {
      cameraObjRef.current.fov = navigationMode === 'walk' ? 58 : 44;
      cameraObjRef.current.updateProjectionMatrix();
    }
    if (ceoAvatarRef.current) {
      // Hide CEO static body when you ARE walking in first-person as the CEO!
      ceoAvatarRef.current.group.visible = navigationMode === 'orbit';
    }
    if (navigationMode === 'walk') {
      cameraFlyRef.current.active = false;
      walkStateRef.current.targetClickPos = null;
    } else {
      const preset = CAMERA_PRESETS[cameraPreset] || CAMERA_PRESETS.overview;
      cameraFlyRef.current.pos.set(...preset.pos);
      cameraFlyRef.current.target.set(...preset.target);
      cameraFlyRef.current.active = true;
    }
  }, [navigationMode, cameraPreset]);

  // Trigger camera preset fly-to (or teleport in Walk Mode!)
  useEffect(() => {
    const preset = CAMERA_PRESETS[cameraPreset] || CAMERA_PRESETS.overview;
    if (navModeRef.current === 'walk') {
      const walkSpots: Record<CameraPresetId, { x: number; z: number; yaw: number }> = {
        overview: { x: 0, z: -2.0, yaw: Math.PI },
        ceo_suite: { x: 0, z: -15.2, yaw: 0 },
        office: { x: -7.5, z: -4.8, yaw: 0.3 },
        workshop: { x: 0, z: 3.2, yaw: Math.PI },
        lounge: { x: 9.8, z: -6.8, yaw: Math.PI },
        warehouse: { x: 9.8, z: 7.5, yaw: -Math.PI / 2 },
      };
      const ws = walkSpots[cameraPreset] || walkSpots.overview;
      walkStateRef.current.pos.set(ws.x, 1.68, ws.z);
      walkStateRef.current.yaw = ws.yaw;
      walkStateRef.current.pitch = -0.06;
      walkStateRef.current.targetClickPos = null;
    } else {
      cameraFlyRef.current.pos.set(...preset.pos);
      cameraFlyRef.current.target.set(...preset.target);
      cameraFlyRef.current.active = true;
    }
  }, [cameraPreset, cameraPresetNonce]);

  // Fly/Walk to selected employee
  useEffect(() => {
    if (!selectedEmployeeId) return;
    const rig = rigsMapRef.current.get(selectedEmployeeId);
    if (!rig) return;
    if (navModeRef.current === 'walk') {
      // Walk right in front of the employee at eye level!
      walkStateRef.current.targetClickPos = new THREE.Vector3(rig.currentPos.x, 1.68, rig.currentPos.z + 2.3);
    } else {
      cameraFlyRef.current.target.set(rig.currentPos.x, 1.25, rig.currentPos.z);
      cameraFlyRef.current.pos.set(rig.currentPos.x + 3.6, 4.8, rig.currentPos.z + 5.8);
      cameraFlyRef.current.active = true;
    }
  }, [selectedEmployeeId, focusEmployeeNonce]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const probeCanvas = document.createElement('canvas');
        const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param) || '');
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xe6ecf2);
    scene.fog = new THREE.Fog(0xe6ecf2, 52, 108);

    const camera = new THREE.PerspectiveCamera(navModeRef.current === 'walk' ? 58 : 44, width / height, 0.15, 175);
    camera.position.set(...CAMERA_PRESETS.overview.pos);
    cameraObjRef.current = camera;

    const isWeakDevice = isSoftwareGl || detectWeak3DDevice();
    shadowsDisabledByHwRef.current = isSoftwareGl;
    const initialShadowsEnabled = !isWeakDevice && enableShadowsRef.current;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    rendererObjRef.current = renderer;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    // Cap pixel ratio at 1.5 max (1 on software WebGL) to reduce GPU fill-rate load
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = initialShadowsEnabled;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Studio Environment Reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const controls = new OrbitControls(camera, renderer.domElement);
    orbitControlsRef.current = controls;
    controls.target.set(...CAMERA_PRESETS.overview.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.screenSpacePanning = false;
    controls.panSpeed = 1.15;
    controls.maxPolarAngle = Math.PI / 2 - 0.14;
    controls.minPolarAngle = 0.18;
    controls.minDistance = 2.8;
    controls.maxDistance = 54;
    controls.enabled = navModeRef.current === 'orbit';
    controls.addEventListener('start', () => {
      cameraFlyRef.current.active = false;
    });

    // Dynamic Local Time-of-Day Lighting (Dawn to Midnight)
    const currentHour = new Date().getHours();
    let sunColor = 0xfff5e4;
    let sunIntensity = 1.55;
    let hemiSky = 0xe0f2fe;
    let hemiGround = 0x9c8266;
    let hemiIntensity = 0.85;

    if (currentHour >= 5 && currentHour < 9) {
      // Dawn / Early Morning (Fajr / Morning Glow)
      sunColor = 0xfde047;
      sunIntensity = 1.35;
      hemiSky = 0xfef08a;
      hemiGround = 0x78350f;
    } else if (currentHour >= 9 && currentHour < 18) {
      // Bright Daytime
      sunColor = 0xfff5e4;
      sunIntensity = 1.65;
      hemiSky = 0xe0f2fe;
      hemiGround = 0x9c8266;
    } else if (currentHour >= 18 && currentHour < 21) {
      // Sunset / Dusk (Golden Hour)
      sunColor = 0xf97316;
      sunIntensity = 1.25;
      hemiSky = 0xfbbf24;
      hemiGround = 0x451a03;
    } else {
      // Night / Midnight (Cozy Studio Night & Neon Ambiance)
      sunColor = 0x38bdf8;
      sunIntensity = 0.75;
      hemiSky = 0x1e3a8a;
      hemiGround = 0x0f172a;
      hemiIntensity = 0.55;
    }

    const hemiLight = new THREE.HemisphereLight(hemiSky, hemiGround, hemiIntensity);
    hemiLight.position.set(0, 32, 0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(sunColor, sunIntensity);
    keyLight.position.set(16, 30, 18);
    keyLight.castShadow = initialShadowsEnabled;
    keyLightObjRef.current = keyLight;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 85;
    keyLight.shadow.camera.left = -24;
    keyLight.shadow.camera.right = 24;
    keyLight.shadow.camera.top = 24;
    keyLight.shadow.camera.bottom = -24;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(currentHour >= 21 || currentHour < 5 ? 0x9333ea : 0xc7d2fe, 0.55);
    rimLight.position.set(-18, 16, -22);
    scene.add(rimLight);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    // Floors (North Office Wood + South Industrial Epoxy)
    const walkableFloors: THREE.Object3D[] = [];

    const woodTex = createWoodFloorTexture(maxAniso);
    const northFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 14.5),
      new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.68, metalness: 0.04 })
    );
    northFloor.rotation.x = -Math.PI / 2;
    northFloor.position.set(0, 0, -6.75);
    northFloor.receiveShadow = true;
    scene.add(northFloor);
    walkableFloors.push(northFloor);

    const shopTex = createWorkshopFloorTexture(maxAniso);
    const southFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 14.5),
      new THREE.MeshStandardMaterial({ map: shopTex, roughness: 0.55, metalness: 0.12 })
    );
    southFloor.rotation.x = -Math.PI / 2;
    southFloor.position.set(0, 0, 7.75);
    southFloor.receiveShadow = true;
    scene.add(southFloor);
    walkableFloors.push(southFloor);

    // Invisible walkable floor proxy for CEO Suite
    const ceoFloorProxy = new THREE.Mesh(
      new THREE.PlaneGeometry(13.0, 7.0),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    ceoFloorProxy.rotation.x = -Math.PI / 2;
    ceoFloorProxy.position.set(0, 0.15, -17.0);
    scene.add(ceoFloorProxy);
    walkableFloors.push(ceoFloorProxy);

    // Click-to-Walk Floor Beacon Ring (visible during Walk Mode auto-walk)
    const walkBeacon = new THREE.Mesh(
      new THREE.RingGeometry(0.28, 0.42, 24),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    walkBeacon.rotation.x = -Math.PI / 2;
    walkBeacon.position.y = 0.05;
    walkBeacon.visible = false;
    scene.add(walkBeacon);

    // Build LUXURY CEO MAIN OFFICE SUITE at Crown North Center
    scene.add(buildLuxuryCeoOffice3D(maxAniso, isAr));

    // CEO Realistic 3D Avatar inside his Luxury Main Office
    const ceoAvatar = buildRealisticHumanCharacter({
      id: 'ceo_alaa',
      name: isAr ? '👑 علاء (المدير التنفيذي CEO)' : '👑 Alaa (CEO)',
      liveBubble: isAr ? 'المكتب الرئيسي • صاحب القرار والموافقات' : 'Ana Ofis • CEO',
      department: 'ceo',
      hairColor: '#18181b',
      shirtColor: '#eab308',
      maxAnisotropy: maxAniso,
    });
    ceoAvatar.group.position.set(0, 0.14, -18.5);
    ceoAvatar.group.rotation.y = 0;
    ceoAvatar.group.visible = navModeRef.current === 'orbit';
    scene.add(ceoAvatar.group);
    ceoAvatarRef.current = ceoAvatar;

    // Zone Mats
    const addZoneMat = (x: number, z: number, w: number, d: number, color: number) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, d),
        new THREE.MeshStandardMaterial({
          color,
          roughness: 0.85,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      );
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.02, z);
      m.receiveShadow = true;
      scene.add(m);
    };
    addZoneMat(-9.2, -10.5, 11.4, 3.0, 0x92400e);
    addZoneMat(-9.2, -6.5, 11.4, 3.0, 0x0f766e);
    addZoneMat(-8.8, -2.7, 8.8, 2.8, 0x1d4ed8);
    addZoneMat(10.6, -4.2, 6.2, 4.4, 0x0d9488);
    addZoneMat(11.6, 8.6, 6.8, 9.2, 0x475569);

    // Zone Floor Signs
    const signCeo = createZoneSignMesh(isAr ? '👑 المكتب الرئيسي الفخم (CEO)' : '👑 CEO Main Suite', '#111827', '#fbbf24', maxAniso, 5.6);
    signCeo.position.set(0, 0.16, -13.1);
    scene.add(signCeo);

    const sign1 = createZoneSignMesh(isAr ? '💼 الإدارة والتسويق والـ SEO والتطوير' : 'Management & Tech', '#1e293b', '#ffffff', maxAniso);
    sign1.position.set(-10.5, 0.035, -13.1);
    scene.add(sign1);

    const sign2 = createZoneSignMesh(isAr ? '☕ الاستراحة وطاولة البينغ بونغ' : 'Break Lounge & Ping-Pong', '#0f766e', '#ffffff', maxAniso);
    sign2.position.set(11.2, 0.035, -13.1);
    scene.add(sign2);

    const sign3 = createZoneSignMesh(isAr ? '🏭 صالة المطبعة والليزر والـ CNC والحدادة' : 'Printing, Laser, CNC & Welding', '#c2410c', '#ffffff', maxAniso);
    sign3.position.set(-3.5, 0.035, 1.45);
    scene.add(sign3);

    const sign4 = createZoneSignMesh(isAr ? '📦 مستودع الخامات والتغليف' : 'Print Materials Warehouse', '#1d4ed8', '#ffffff', maxAniso);
    sign4.position.set(11.6, 0.035, 3.3);
    scene.add(sign4);

    // Architectural Walls & Glass Partitions (Outer Walls Auto-Cutaway on 360° Orbit so Camera NEVER hits a blank wall!)
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xe7e2da, roughness: 0.78, metalness: 0.02 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xdbeafe,
      roughness: 0.08,
      metalness: 0.05,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    const mullionMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.7 });

    const cutawayWalls: Array<{ obj: THREE.Object3D; side: string }> = [];
    // Register CEO Suite back & side walls for automatic 360° camera cutaway!
    scene.traverse((obj) => {
      if (obj.userData?.cutawaySide) {
        cutawayWalls.push({ obj, side: String(obj.userData.cutawaySide) });
      }
    });

    const addWall = (x: number, z: number, w: number, h: number, d: number, isGlass = false, cutawaySide?: string) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), isGlass ? glassMat : wallMat);
      m.position.set(x, h / 2, z);
      if (!isGlass) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
      scene.add(m);
      if (cutawaySide) {
        cutawayWalls.push({ obj: m, side: cutawaySide });
      }
    };

    // North, West, East, South Outer Walls (Auto-Hide when camera orbits behind them!)
    addWall(-11.8, -14.0, 10.6, 2.7, 0.35, false, 'north');
    addWall(11.8, -14.0, 10.6, 2.7, 0.35, false, 'north');
    addWall(-17.0, 0.5, 0.35, 2.7, 29.0, false, 'west');
    addWall(17.0, 0.5, 0.35, 2.7, 29.0, false, 'east');
    addWall(0, 15.0, 34.4, 0.65, 0.35, false, 'south');

    // Divider Glass Wall between North Office Wing and South Printing Factory (Z = 0.5)
    addWall(-10.2, 0.5, 13.4, 2.4, 0.12, true);
    addWall(10.2, 0.5, 13.4, 2.4, 0.12, true);
    const topRailL = new THREE.Mesh(new THREE.BoxGeometry(13.4, 0.1, 0.18), mullionMat);
    topRailL.position.set(-10.2, 2.45, 0.5);
    const topRailR = new THREE.Mesh(new THREE.BoxGeometry(13.4, 0.1, 0.18), mullionMat);
    topRailR.position.set(10.2, 2.45, 0.5);
    scene.add(topRailL, topRailR);

    // Meeting Room Panoramic Low Knee-Wall + Crystal Glass (Zero Blind Spots when Walking!)
    addWall(-1.6, -9.9, 0.16, 0.85, 7.8, false);
    addWall(-1.6, -9.9, 0.08, 2.35, 7.8, true);
    addWall(5.2, -9.9, 0.16, 0.85, 7.8, false);
    addWall(5.2, -9.9, 0.08, 2.35, 7.8, true);
    addWall(1.8, -6.0, 6.8, 2.1, 0.08, true);

    // Populate Desks (4 Executive/Legal Desks + 6 Marketing/Tech/Support Desks + Logistics Dispatch Desk)
    scene.add(buildOfficeDesk3D(-14.2, -9.5, 0xf97316)); // GM
    scene.add(buildOfficeDesk3D(-10.8, -9.5, 0xf59e0b)); // COO
    scene.add(buildOfficeDesk3D(-7.4, -9.5, 0x10b981));  // CFO
    scene.add(buildOfficeDesk3D(-4.0, -9.5, 0xd97706));  // Legal Counsel (المستشار القانوني / المحامي)
    scene.add(buildOfficeDesk3D(-13.2, -5.4, 0x06b6d4));
    scene.add(buildOfficeDesk3D(-9.2, -5.4, 0xec4899));
    scene.add(buildOfficeDesk3D(-5.2, -5.4, 0x8b5cf6));
    scene.add(buildOfficeDesk3D(-13.2, -1.6, 0x3b82f6));
    scene.add(buildOfficeDesk3D(-9.2, -1.6, 0x6366f1));
    scene.add(buildOfficeDesk3D(-5.2, -1.6, 0x22c55e));
    scene.add(buildOfficeDesk3D(6.8, 13.0, 0x0ea5e9));

    scene.add(buildMeetingRoomFurniture3D(1.8, -9.2));
    scene.add(buildCoffeeLounge3D(10.8, -11.4));

    // Populate ALL 10 Advertising & Printing Factory Machines
    const machineRefs: AnimatedMachineRefs = {
      offsetRollers: [],
      offsetBeacon: null,
      uvCarriage: null,
      uvGlowLight: null,
      uvFlatbedGantry: null,
      uvFlatbedLed: null,
      dtfCarriage: null,
      dtfPressPlaten: null,
      plotterHead: null,
      embroideryNeedle: null,
      neonGlowMesh: null,
      laserGantry: null,
      laserHead: null,
      laserBeam: null,
      laserSpark: null,
      cncBridge: null,
      cncSpindle: null,
      weldArcLight: null,
      weldSparks: null,
      pingPongBall: null,
    };

    scene.add(buildPingPongTable3D(10.6, -4.2, machineRefs));
    // North Machinery Row: Pre-Press | Banner Roll 3.2m | UV Flatbed + UV-DTF | DTF + Heatpress | Plotter | Embroidery | Neon | Materials
    scene.add(buildPrepressStation3D(-15.2, 3.3));
    scene.add(buildBannerUVPrinter3D(-11.4, 3.6, machineRefs));
    scene.add(buildUvDtfFlatbed3D(-7.6, 3.6, machineRefs));
    scene.add(buildDtfHeatpress3D(-3.8, 3.6, machineRefs));
    scene.add(buildPlotterLaminator3D(0.0, 3.6, machineRefs));
    scene.add(buildEmbroideryMachine3D(3.8, 3.6, machineRefs));
    scene.add(buildNeonBench3D(7.6, 3.6, machineRefs));
    scene.add(buildMaterialsWarehouse3D(11.4, 5.4));
    // South Machinery Row: 4-Color Offset | CO2/Fiber Laser | CNC Router | Blacksmith Welding | Quality Control | Procurement
    scene.add(buildOffsetPress3D(-13.5, 12.2, machineRefs));
    scene.add(buildLaserCutter3D(-8.1, 12.2, machineRefs));
    scene.add(buildCNCRouter3D(-2.7, 12.2, machineRefs));
    scene.add(buildBlacksmithBay3D(2.7, 12.2, machineRefs));
    scene.add(buildQcStation3D(8.1, 12.2));
    scene.add(buildProcurementDesk3D(13.5, 12.2));

    // Potted Indoor Plants
    const addPlant = (px: number, pz: number) => {
      const p = new THREE.Group();
      p.position.set(px, 0, pz);
      const pot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.22, 0.48, 12),
        new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.7 })
      );
      pot.position.y = 0.24;
      pot.castShadow = true;
      p.add(pot);
      const foliageMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.8 });
      const crown1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.38, 1), foliageMat);
      crown1.position.y = 0.78;
      crown1.castShadow = true;
      const crown2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.26, 1), foliageMat);
      crown2.position.set(0.14, 1.05, 0.08);
      p.add(crown1, crown2);
      scene.add(p);
    };
    addPlant(-15.8, -12.8);
    addPlant(-5.6, -14.6);
    addPlant(5.6, -14.6);
    addPlant(15.6, -12.8);
    addPlant(15.6, -1.2);
    addPlant(-15.8, -1.2);

    // Create Realistic 3D Employee Rigs + Cached TalkingHead / Ready Player Me GLTF Loader
    const gltfLoader = new GLTFLoader();
    const gltfTemplateCache = new Map<string, Promise<any>>();
    const rigsMap = new Map<string, EmployeeRig>();
    const clickableHitboxes: THREE.Object3D[] = [];

    const getCachedGltf = (url: string) => {
      let p = gltfTemplateCache.get(url);
      if (!p) {
        p = new Promise((resolve, reject) => {
          gltfLoader.load(url, resolve, undefined, reject);
        });
        gltfTemplateCache.set(url, p);
      }
      return p;
    };

    const loadRpmAvatarForRig = (
      rig: EmployeeRig,
      rawUrl: string,
      appearance: {
        shirtColor: string;
        hairColor?: string;
        skinTone?: string;
        facePhotoUrl?: string;
        outfitPhotoUrl?: string;
        fullPhotoUrl?: string;
        faceZoom?: number;
        faceOffsetY?: number;
        faceShape?: AvatarFaceShape;
        hairStyle?: AvatarHairStyle;
        outfitStyle?: AvatarOutfitStyle;
        bodyShape?: AvatarBodyShape;
        lipColor?: string;
        showGlasses?: boolean;
        showEarrings?: boolean;
        isFemale?: boolean;
      }
    ) => {
      const cleanUrl = rawUrl.trim();
      const appearanceKey = `${cleanUrl}|${appearance.shirtColor}|${appearance.hairColor || ''}|${appearance.skinTone || ''}|${appearance.faceShape || ''}|${appearance.faceZoom || 1}|${appearance.faceOffsetY || 0}|${appearance.hairStyle || ''}|${appearance.outfitStyle || ''}|${appearance.bodyShape || ''}|${appearance.lipColor || ''}|${Boolean(appearance.showGlasses)}|${Boolean(appearance.showEarrings)}|${(appearance.facePhotoUrl || '').slice(0, 48)}|${(appearance.facePhotoUrl || '').length}|${(appearance.outfitPhotoUrl || '').slice(0, 48)}|${(appearance.outfitPhotoUrl || '').length}`;

      if (!cleanUrl) {
        if (rig.rpmRoot) {
          rig.group.remove(rig.rpmRoot);
          rig.rpmRoot = null;
          rig.rpmMorphMeshes = [];
          rig.rpmHeadBone = null;
          rig.rpmBones = undefined;
        }
        rig.bodyPivot.visible = true;
        rig.loadedGlbUrl = '';
        rig.loadingGlbUrl = '';
        rig.appliedAppearanceKey = '';
        return;
      }

      // If same GLB is already loaded, only re-apply skin/shirt/facePhoto if appearance changed!
      if (rig.loadedGlbUrl === cleanUrl && rig.rpmRoot) {
        if (rig.appliedAppearanceKey !== appearanceKey) {
          rig.appliedAppearanceKey = appearanceKey;
          applyAvatarAppearanceAndFacePhoto(rig.rpmRoot, {
            ...appearance,
            maxAnisotropy: maxAniso,
          }).catch(() => {});
        }
        return;
      }

      if (rig.loadingGlbUrl === cleanUrl) return;
      // Validate safe protocol (local /avatars/, https:, http:, blob:)
      if (!/^(\/avatars\/|https?:\/\/|blob:)/i.test(cleanUrl)) return;

      rig.loadingGlbUrl = cleanUrl;
      getCachedGltf(cleanUrl)
        .then(async (gltf) => {
          if (disposed || rig.loadingGlbUrl !== cleanUrl) return;
          if (rig.rpmRoot) {
            rig.group.remove(rig.rpmRoot);
          }
          const model = SkeletonUtils.clone(gltf.scene);
          const morphMeshes: THREE.Mesh[] = [];
          const bones: NonNullable<EmployeeRig['rpmBones']> = {};

          model.traverse((child: any) => {
            if (child.isMesh) {
              child.castShadow = false;
              child.receiveShadow = true;
              child.frustumCulled = false;

              if (child.morphTargetDictionary && child.morphTargetInfluences) {
                morphMeshes.push(child);
              }
            }
            if (child.isBone) {
              const bn = String(child.name || '');
              if (!bones.head && bn === 'Head') bones.head = child;
              else if (!bones.head && /head/i.test(bn) && !/top|end/i.test(bn)) bones.head = child;
              else if (!bones.spine && (bn === 'Spine2' || bn === 'Spine1')) bones.spine = child;
              else if (!bones.leftArm && bn === 'LeftArm') bones.leftArm = child;
              else if (!bones.rightArm && bn === 'RightArm') bones.rightArm = child;
              else if (!bones.leftForeArm && bn === 'LeftForeArm') bones.leftForeArm = child;
              else if (!bones.rightForeArm && bn === 'RightForeArm') bones.rightForeArm = child;
              else if (!bones.leftUpLeg && bn === 'LeftUpLeg') bones.leftUpLeg = child;
              else if (!bones.rightUpLeg && bn === 'RightUpLeg') bones.rightUpLeg = child;
            }
          });

          // Apply realistic non-white skin tone, vibrant uniform shirt/dress color, and optional real face photo projection!
          await applyAvatarAppearanceAndFacePhoto(model, {
            ...appearance,
            maxAnisotropy: maxAniso,
          });
          if (disposed || rig.loadingGlbUrl !== cleanUrl) return;

          // Apply natural TalkingHead standing arm pose (arms resting gracefully along the body instead of wide A-pose!)
          if (bones.leftArm) {
            bones.leftArm.rotation.set(1.275, 0.544, -0.092);
          }
          if (bones.rightArm) {
            bones.rightArm.rotation.set(1.313, -0.424, 0.131);
          }
          if (bones.leftForeArm) bones.leftForeArm.rotation.set(0.0, 0.0, 0.302);
          if (bones.rightForeArm) bones.rightForeArm.rotation.set(0.0, 0.0, -0.317);

          // Normalize height to 1.74m grounded cleanly at y = 0
          model.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(model);
          const size = new THREE.Vector3();
          box.getSize(size);
          if (size.y > 0.05) {
            const scale = 1.74 / size.y;
            model.scale.setScalar(scale);
          }
          model.updateMatrixWorld(true);
          const boxAfter = new THREE.Box3().setFromObject(model);
          model.position.y -= boxAfter.min.y;

          rig.group.add(model);
          rig.rpmRoot = model;
          rig.rpmBaseY = model.position.y;
          rig.rpmMorphMeshes = morphMeshes;
          rig.rpmHeadBone = bones.head || null;
          rig.rpmBones = bones;
          rig.loadedGlbUrl = cleanUrl;
          rig.loadingGlbUrl = '';
          rig.appliedAppearanceKey = appearanceKey;
          rig.bodyPivot.visible = false;
        })
        .catch(() => {
          if (rig.loadingGlbUrl === cleanUrl) {
            rig.loadingGlbUrl = '';
            const fallbackBuiltIn = appearance.isFemale ? '/avatars/brunette.glb' : '/avatars/avatarsdk.glb';
            if (cleanUrl !== fallbackBuiltIn) {
              loadRpmAvatarForRig(rig, fallbackBuiltIn, appearance);
            } else {
              rig.bodyPivot.visible = true;
            }
          }
        });
    };

    // Upgrade the CEO Avatar inside the Luxury CEO Suite to a real TalkingHead GLB human with dark suit & natural skin!
    if (ceoAvatarRef.current) {
      ceoAvatarRef.current.bodyPivot.visible = false;
      loadRpmAvatarForRig(ceoAvatarRef.current, '/avatars/avatarsdk.glb', {
        shirtColor: '#1e293b',
        hairColor: '#111827',
        skinTone: '#e5b894',
        facePhotoUrl: ceoFacePhotoRef.current,
      });
    }

    const syncRigs = () => {
      const list = employeesRef.current;
      const placeCounts: Record<string, number> = {};

      // Keep CEO avatar face photo synced if updated
      if (ceoAvatarRef.current) {
        loadRpmAvatarForRig(ceoAvatarRef.current, '/avatars/avatarsdk.glb', {
          shirtColor: '#1e293b',
          hairColor: '#111827',
          skinTone: '#e5b894',
          facePhotoUrl: ceoFacePhotoRef.current,
        });
      }

      list.forEach((emp) => {
        const idx = placeCounts[emp.place] || 0;
        placeCounts[emp.place] = idx + 1;

        let rig = rigsMap.get(emp.id);
        const dest = getStationTransform(emp, idx);

        if (!rig) {
          rig = buildRealisticHumanCharacter({
            id: emp.id,
            name: emp.name,
            liveBubble: emp.liveBubble,
            department: emp.department,
            hairColor: emp.hairColor,
            shirtColor: emp.shirtColor,
            machineType: emp.machineType,
            maxAnisotropy: maxAniso,
          });
          // Hide legacy procedural capsule figure while realistic GLB human loads!
          rig.bodyPivot.visible = false;
          rig.currentPos.set(dest.x, 0, dest.z);
          rig.targetPos.set(dest.x, 0, dest.z);
          rig.targetRotY = dest.rotY;
          rig.group.position.copy(rig.currentPos);
          rig.group.rotation.y = dest.rotY;
          scene.add(rig.group);
          rigsMap.set(emp.id, rig);
          clickableHitboxes.push(rig.hitbox);
        } else {
          rig.targetPos.set(dest.x, 0, dest.z);
          rig.targetRotY = dest.rotY;
        }

        // Sync TalkingHead / Ready Player Me GLB realistic human avatar + skin/shirt/facePhoto!
        const isFemaleDefault =
          emp.bodyGender === 'F' ||
          emp.id === 'customer_support_sales' ||
          emp.id === 'whatsapp_quote_specialist';
        const defaultGlb = isFemaleDefault ? '/avatars/brunette.glb' : '/avatars/avatarsdk.glb';
        const desiredGlb =
          emp.avatarGlbUrl && /^(\/avatars\/|https?:\/\/|blob:)/i.test(emp.avatarGlbUrl.trim())
            ? emp.avatarGlbUrl.trim()
            : defaultGlb;

        loadRpmAvatarForRig(rig, desiredGlb, {
          shirtColor: emp.shirtColor,
          hairColor: emp.hairColor,
          skinTone: emp.skinTone || getDefaultSkinToneForEmployee(emp.id),
          facePhotoUrl: emp.facePhotoUrl,
          outfitPhotoUrl: emp.outfitPhotoUrl,
          fullPhotoUrl: emp.fullPhotoUrl,
          faceZoom: emp.faceZoom,
          faceOffsetY: emp.faceOffsetY,
          faceShape: emp.faceShape,
          hairStyle: emp.hairStyle,
          outfitStyle: emp.outfitStyle,
          bodyShape: emp.bodyShape,
          lipColor: emp.lipColor,
          showGlasses: emp.showGlasses,
          showEarrings: emp.showEarrings,
          isFemale: isFemaleDefault || desiredGlb.includes('brunette.glb'),
        });

        // Load real face portrait image for the floating 3D nameplate badge
        const photoUrl = emp.facePhotoUrl || '';
        if (photoUrl !== (rig.badgePhotoUrl || '')) {
          rig.badgePhotoUrl = photoUrl;
          if (photoUrl) {
            const img = new Image();
            if (/^https?:\/\//i.test(photoUrl)) img.crossOrigin = 'anonymous';
            img.onload = () => {
              if (!rig) return;
              rig.badgePhotoImg = img;
              rig.lastLabelKey = ''; // Force nameplate redraw with real face portrait
              syncRigs();
            };
            img.src = photoUrl;
          } else {
            rig.badgePhotoImg = null;
          }
        }

        const isSel = selectedIdRef.current === emp.id;
        const needsApr = Boolean(emp.needsApproval);
        const statusHex = needsApr
          ? '#fbbf24'
          : emp.isBusyThinking
          ? '#f97316'
          : emp.status === 'working'
          ? '#10b981'
          : emp.status === 'in_meeting'
          ? '#8b5cf6'
          : emp.status === 'on_break'
          ? '#06b6d4'
          : '#f59e0b';

        (rig.haloMesh.material as THREE.MeshBasicMaterial).color.set(isSel ? '#f97316' : statusHex);
        rig.labelSprite.visible = showBubblesRef.current || isSel || Boolean(emp.isSpeaking) || needsApr;
        (rig.labelSprite.material as THREE.SpriteMaterial).depthTest = !(isSel || Boolean(emp.isSpeaking));
        rig.labelSprite.renderOrder = isSel || emp.isSpeaking ? 25 : 12;

        const labelKey = `${emp.name}|${emp.liveBubble}|${statusHex}|${isSel}|${Boolean(emp.isSpeaking)}|${needsApr}|${rig.badgePhotoImg ? photoUrl.slice(0, 32) : ''}`;
        if (rig.lastLabelKey !== labelKey) {
          rig.lastLabelKey = labelKey;
          drawLabelCanvas(
            rig.labelCanvas,
            emp.name,
            emp.liveBubble,
            statusHex,
            isSel,
            Boolean(emp.isSpeaking),
            needsApr,
            rig.badgePhotoImg
          );
          rig.labelTex.needsUpdate = true;
        }
      });
    };

    syncRigs();
    rigsMapRef.current = rigsMap;

    // Keyboard WASD / Arrows for Walk-Around Mode
    const keysDown: Record<string, boolean> = {};
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      keysDown[e.code] = true;
      if (navModeRef.current === 'walk' && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysDown[e.code] = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    // Pointer Interaction: Raycast Employees + Walk Mode Drag-Look & Click-to-Walk on Floor
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };
    let isDraggingLook = false;
    let lastDragPos = { x: 0, y: 0 };
    let lastHoverTime = 0;

    const getCanvasPointer = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (ev: PointerEvent) => {
      pointerDownPos = { x: ev.clientX, y: ev.clientY };
      lastDragPos = { x: ev.clientX, y: ev.clientY };
      if (navModeRef.current === 'walk') {
        isDraggingLook = true;
      }
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (navModeRef.current === 'walk' && isDraggingLook) {
        const dx = ev.clientX - lastDragPos.x;
        const dy = ev.clientY - lastDragPos.y;
        lastDragPos = { x: ev.clientX, y: ev.clientY };
        walkStateRef.current.yaw -= dx * 0.0045;
        walkStateRef.current.pitch = THREE.MathUtils.clamp(walkStateRef.current.pitch - dy * 0.0035, -0.55, 0.48);
        return;
      }

      const now = performance.now();
      if (now - lastHoverTime < 65) return;
      lastHoverTime = now;
      getCanvasPointer(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableHitboxes, false);
      renderer.domElement.style.cursor = hits.length > 0 ? 'pointer' : navModeRef.current === 'walk' ? 'move' : 'grab';
    };

    const onPointerUp = (ev: PointerEvent) => {
      isDraggingLook = false;
      const dist = Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y);
      if (dist > 7) return;

      getCanvasPointer(ev);
      raycaster.setFromCamera(pointer, camera);

      // Priority 1: Click on any 3D employee
      const empHits = raycaster.intersectObjects(clickableHitboxes, false);
      if (empHits.length > 0) {
        const empId = empHits[0].object.userData.employeeId;
        if (empId) {
          onSelectRef.current(String(empId));
          return;
        }
      }

      // Priority 2: In Walk Mode, click anywhere on the floor to smoothly walk there!
      if (navModeRef.current === 'walk') {
        const floorHits = raycaster.intersectObjects(walkableFloors, false);
        if (floorHits.length > 0) {
          const pt = floorHits[0].point;
          const clampedX = THREE.MathUtils.clamp(pt.x, -15.8, 15.8);
          const clampedZ = THREE.MathUtils.clamp(pt.z, -19.6, 13.8);
          walkStateRef.current.targetClickPos = new THREE.Vector3(clampedX, 1.68, clampedZ);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(container.clientWidth, 320);
      const h = Math.max(container.clientHeight, 320);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Animation Loop with Software WebGL Fence Pacing
    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;
    let lastWalkReportMs = 0;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 85);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.08);
      const elapsed = clock.getElapsedTime();

      syncRigs();

      // =====================================================================
      // CAMERA: FIRST-PERSON WALK MODE vs FREE-PAN ORBIT 3D MODE
      // =====================================================================
      if (navModeRef.current === 'walk') {
        const ws = walkStateRef.current;
        const pad = walkControlRef.current;

        const fwdInput =
          (keysDown['KeyW'] || keysDown['ArrowUp'] || pad.forward ? 1 : 0) -
          (keysDown['KeyS'] || keysDown['ArrowDown'] || pad.backward ? 1 : 0);
        const strafeInput =
          (keysDown['KeyD'] || pad.right ? 1 : 0) -
          (keysDown['KeyA'] || pad.left ? 1 : 0);
        const turnInput =
          (keysDown['KeyQ'] || keysDown['ArrowLeft'] || pad.turnLeft ? 1 : 0) -
          (keysDown['KeyE'] || keysDown['ArrowRight'] || pad.turnRight ? 1 : 0);

        if (turnInput !== 0) {
          ws.yaw += turnInput * 2.0 * dt;
        }

        const speed = keysDown['ShiftLeft'] || keysDown['ShiftRight'] ? 10.5 : 6.4;
        let isWalkingNow = false;

        if (fwdInput !== 0 || strafeInput !== 0) {
          ws.targetClickPos = null;
          _walkFwd.set(-Math.sin(ws.yaw), 0, -Math.cos(ws.yaw)).normalize();
          _walkRight.set(Math.cos(ws.yaw), 0, -Math.sin(ws.yaw)).normalize();
          _walkStep.set(0, 0, 0).addScaledVector(_walkFwd, fwdInput).addScaledVector(_walkRight, strafeInput);
          if (_walkStep.lengthSq() > 0.001) {
            _walkStep.normalize().multiplyScalar(speed * dt);
            ws.pos.add(_walkStep);
            isWalkingNow = true;
          }
        } else if (ws.targetClickPos) {
          _moveDir.subVectors(ws.targetClickPos, ws.pos);
          _moveDir.y = 0;
          const dist = _moveDir.length();
          if (dist > 0.25) {
            _moveDir.normalize();
            ws.pos.addScaledVector(_moveDir, Math.min(dist, speed * dt));
            const desiredYaw = Math.atan2(-_moveDir.x, -_moveDir.z);
            let diff = desiredYaw - ws.yaw;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            ws.yaw += diff * Math.min(1, dt * 6);
            isWalkingNow = true;
            walkBeacon.visible = true;
            walkBeacon.position.set(ws.targetClickPos.x, 0.06, ws.targetClickPos.z);
          } else {
            ws.targetClickPos = null;
            walkBeacon.visible = false;
          }
        } else {
          walkBeacon.visible = false;
        }

        // Keep walker cleanly inside entire building (from CEO Suite back wall to Factory south edge)
        ws.pos.x = THREE.MathUtils.clamp(ws.pos.x, -16.0, 16.0);
        ws.pos.z = THREE.MathUtils.clamp(ws.pos.z, -19.8, 14.0);
        const baseEyeY = ws.pos.z < -13.6 ? 1.84 : 1.72;
        const bob = isWalkingNow ? Math.sin(elapsed * 10.5) * 0.042 : 0;

        camera.position.set(ws.pos.x, baseEyeY + bob, ws.pos.z);
        camera.rotation.order = 'YXZ';
        camera.rotation.y = ws.yaw;
        camera.rotation.x = ws.pitch;
        camera.rotation.z = 0;

        // Throttled live position update for interactive 2D Floor Mini-Map
        const nowMs = performance.now();
        if (onWalkPosRef.current && nowMs - lastWalkReportMs > 120) {
          lastWalkReportMs = nowMs;
          onWalkPosRef.current({ x: ws.pos.x, z: ws.pos.z, yaw: ws.yaw });
        }
      } else {
        walkBeacon.visible = false;
        // Free WASD / Arrow floor-gliding even in Orbit Mode so camera is never stuck in the middle!
        const orbitFwd =
          (keysDown['KeyW'] || keysDown['ArrowUp'] ? 1 : 0) -
          (keysDown['KeyS'] || keysDown['ArrowDown'] ? 1 : 0);
        const orbitRight =
          (keysDown['KeyD'] || keysDown['ArrowRight'] ? 1 : 0) -
          (keysDown['KeyA'] || keysDown['ArrowLeft'] ? 1 : 0);
        if (orbitFwd !== 0 || orbitRight !== 0) {
          cameraFlyRef.current.active = false;
          camera.getWorldDirection(_walkFwd);
          _walkFwd.y = 0;
          if (_walkFwd.lengthSq() > 0.001) _walkFwd.normalize();
          _walkRight.set(-_walkFwd.z, 0, _walkFwd.x).normalize();
          const panSpd = 12 * dt;
          _walkStep.set(0, 0, 0).addScaledVector(_walkFwd, orbitFwd * panSpd).addScaledVector(_walkRight, orbitRight * panSpd);
          camera.position.add(_walkStep);
          controls.target.add(_walkStep);
          controls.target.x = THREE.MathUtils.clamp(controls.target.x, -16, 16);
          controls.target.z = THREE.MathUtils.clamp(controls.target.z, -19.5, 14.5);
        }

        if (cameraFlyRef.current.active) {
          _targetCamPos.copy(cameraFlyRef.current.pos);
          _targetCtrlPos.copy(cameraFlyRef.current.target);
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetCamPos.x, 4.5, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetCamPos.y, 4.5, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetCamPos.z, 4.5, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetCtrlPos.x, 5.0, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetCtrlPos.y, 5.0, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetCtrlPos.z, 5.0, dt);
          if (camera.position.distanceTo(_targetCamPos) < 0.08 && controls.target.distanceTo(_targetCtrlPos) < 0.08) {
            cameraFlyRef.current.active = false;
          }
        }
        controls.update();
      }

      // Auto-Cutaway Exterior Walls in Orbit Mode so spinning 360° NEVER shows a giant blank wall blocking the office!
      const isWalkMode = navModeRef.current === 'walk';
      cutawayWalls.forEach(({ obj, side }) => {
        if (isWalkMode) {
          obj.visible = true;
          return;
        }
        if (side === 'north') obj.visible = camera.position.z > -12.5;
        else if (side === 'ceo_north') obj.visible = camera.position.z > -18.2;
        else if (side === 'ceo_west') obj.visible = !(camera.position.x < -5.8 && camera.position.z < -8.5);
        else if (side === 'ceo_east') obj.visible = !(camera.position.x > 5.8 && camera.position.z < -8.5);
        else if (side === 'west') obj.visible = camera.position.x > -14.5;
        else if (side === 'east') obj.visible = camera.position.x < 14.5;
        else if (side === 'south') obj.visible = camera.position.z < 14.5;
      });

      // Subtle CEO Avatar breathing animation
      if (ceoAvatarRef.current && ceoAvatarRef.current.group.visible) {
        ceoAvatarRef.current.bodyPivot.position.y = Math.sin(elapsed * 2.0) * 0.018;
        ceoAvatarRef.current.headGroup.rotation.y = Math.sin(elapsed * 0.7) * 0.22;
      }

      // Animate Workshop Machines based on live employees
      const empList = employeesRef.current;
      const isMachineActive = (mType: string) =>
        empList.some((e) => e.machineType === mType && e.place === 'workshop_floor' && e.status === 'working');

      if (isMachineActive('offset_press')) {
        machineRefs.offsetRollers.forEach((r) => { r.rotation.y += dt * 4.5; });
        if (machineRefs.offsetBeacon) {
          machineRefs.offsetBeacon.color.setHex(0x10b981);
          machineRefs.offsetBeacon.emissive.setHex(0x10b981);
        }
      } else if (machineRefs.offsetBeacon) {
        machineRefs.offsetBeacon.color.setHex(0xf59e0b);
        machineRefs.offsetBeacon.emissive.setHex(0xf59e0b);
      }

      if (machineRefs.uvCarriage) {
        if (isMachineActive('banner_uv_printer')) {
          machineRefs.uvCarriage.position.x = Math.sin(elapsed * 2.1) * 1.75;
          if (machineRefs.uvGlowLight) machineRefs.uvGlowLight.emissiveIntensity = 1.7 + Math.sin(elapsed * 8) * 0.4;
        } else {
          machineRefs.uvCarriage.position.x = THREE.MathUtils.damp(machineRefs.uvCarriage.position.x, -1.7, 3, dt);
          if (machineRefs.uvGlowLight) machineRefs.uvGlowLight.emissiveIntensity = 0.15;
        }
      }

      // Animate UV Flatbed + UV-DTF Printer Gantry & Violet UV Curing Strip
      if (machineRefs.uvFlatbedGantry) {
        if (isMachineActive('uv_dtf_printer')) {
          machineRefs.uvFlatbedGantry.position.x = Math.sin(elapsed * 1.8) * 1.15;
          if (machineRefs.uvFlatbedLed) machineRefs.uvFlatbedLed.emissiveIntensity = 1.8 + Math.sin(elapsed * 9) * 0.4;
        } else {
          machineRefs.uvFlatbedGantry.position.x = THREE.MathUtils.damp(machineRefs.uvFlatbedGantry.position.x, -1.1, 3, dt);
          if (machineRefs.uvFlatbedLed) machineRefs.uvFlatbedLed.emissiveIntensity = 0.2;
        }
      }

      // Animate DTF Textile Printer Carriage & Hydraulic Heat Press Platen
      if (machineRefs.dtfCarriage && machineRefs.dtfPressPlaten) {
        if (isMachineActive('dtf_heatpress')) {
          machineRefs.dtfCarriage.position.x = -0.9 + Math.sin(elapsed * 3.1) * 0.65;
          const pressCycle = Math.sin(elapsed * 1.4);
          machineRefs.dtfPressPlaten.position.y = pressCycle > 0.2 ? 0.96 : 1.28;
        } else {
          machineRefs.dtfCarriage.position.x = THREE.MathUtils.damp(machineRefs.dtfCarriage.position.x, -1.4, 3, dt);
          machineRefs.dtfPressPlaten.position.y = THREE.MathUtils.damp(machineRefs.dtfPressPlaten.position.y, 1.28, 4, dt);
        }
      }

      // Animate Embroidery Needle & Neon Sign Glow
      if (machineRefs.embroideryNeedle && isMachineActive('embroidery_machine')) {
        machineRefs.embroideryNeedle.position.y = 1.05 + Math.sin(elapsed * 32) * 0.08;
      }
      if (machineRefs.neonGlowMesh && isMachineActive('neon_assembly')) {
        machineRefs.neonGlowMesh.emissiveIntensity = 1.4 + Math.sin(elapsed * 12) * 0.8;
      }

      if (machineRefs.laserGantry && machineRefs.laserHead) {
        if (isMachineActive('laser_cutter')) {
          machineRefs.laserGantry.position.x = Math.sin(elapsed * 1.6) * 0.95;
          machineRefs.laserHead.position.z = Math.cos(elapsed * 2.7) * 0.55;
          if (machineRefs.laserBeam) machineRefs.laserBeam.visible = true;
          if (machineRefs.laserSpark) {
            machineRefs.laserSpark.visible = true;
            machineRefs.laserSpark.scale.setScalar(0.8 + Math.sin(elapsed * 28) * 0.4);
          }
        } else {
          if (machineRefs.laserBeam) machineRefs.laserBeam.visible = false;
          if (machineRefs.laserSpark) machineRefs.laserSpark.visible = false;
        }
      }

      if (machineRefs.cncBridge && machineRefs.cncSpindle && isMachineActive('cnc_router')) {
        machineRefs.cncBridge.position.x = Math.sin(elapsed * 0.9) * 1.45;
        machineRefs.cncSpindle.position.z = Math.sin(elapsed * 2.2) * 0.72;
        machineRefs.cncSpindle.rotation.y += dt * 12;
      }

      if (machineRefs.weldArcLight && machineRefs.weldSparks) {
        if (isMachineActive('blacksmith_welding')) {
          const flicker = Math.sin(elapsed * 37) * Math.cos(elapsed * 23) > -0.2;
          machineRefs.weldArcLight.intensity = flicker ? 4.2 : 0.4;
          machineRefs.weldSparks.visible = flicker;
          machineRefs.weldSparks.rotation.y += dt * 7;
        } else {
          machineRefs.weldArcLight.intensity = 0;
          machineRefs.weldSparks.visible = false;
        }
      }

      const hasPingPongPlayers = empList.some((e) => e.place === 'game_area');
      if (machineRefs.pingPongBall) {
        if (hasPingPongPlayers) {
          const t = elapsed * 3.4;
          machineRefs.pingPongBall.position.x = Math.sin(t) * 1.15;
          machineRefs.pingPongBall.position.y = 0.92 + Math.abs(Math.cos(t * 2)) * 0.42;
          machineRefs.pingPongBall.position.z = Math.sin(t * 0.7) * 0.45;
        } else {
          machineRefs.pingPongBall.position.set(0.2, 0.88, 0.15);
        }
      }

      // Animate Every Realistic 3D Employee
      empList.forEach((emp, idx) => {
        const rig = rigsMap.get(emp.id);
        if (!rig) return;

        _tmpVec.copy(rig.targetPos);
        const crossingCorridor =
          (rig.currentPos.z < 0.2 && rig.targetPos.z > 0.8) ||
          (rig.currentPos.z > 0.8 && rig.targetPos.z < 0.2);

        if (crossingCorridor && Math.abs(rig.currentPos.x) > 2.2) {
          _tmpVec.set(0, 0, rig.currentPos.z < 0.5 ? -0.4 : 1.4);
        }

        _moveDir.subVectors(_tmpVec, rig.currentPos);
        const dist = _moveDir.length();
        const walkSpeed = 4.5;

        if (dist > 0.08) {
          const step = Math.min(dist, walkSpeed * dt);
          _moveDir.normalize();
          rig.currentPos.addScaledVector(_moveDir, step);
          rig.group.position.copy(rig.currentPos);

          const heading = Math.atan2(_moveDir.x, _moveDir.z);
          rig.group.rotation.y = THREE.MathUtils.damp(rig.group.rotation.y, heading, 8, dt);

          const stride = Math.sin(elapsed * 9.5 + idx) * 0.52;
          rig.leftLeg.rotation.x = stride;
          rig.rightLeg.rotation.x = -stride;
          rig.leftArm.rotation.x = -stride * 0.65;
          rig.rightArm.rotation.x = stride * 0.65;
          rig.bodyPivot.position.y = Math.abs(Math.sin(elapsed * 9.5 + idx)) * 0.055;

          // Animate real TalkingHead GLB skeleton while walking!
          if (rig.rpmRoot && rig.rpmBones) {
            rig.rpmRoot.position.y = (rig.rpmBaseY || 0) + Math.abs(Math.sin(elapsed * 9.5 + idx)) * 0.04;
            if (rig.rpmBones.leftArm) rig.rpmBones.leftArm.rotation.x = 1.15 - stride * 0.45;
            if (rig.rpmBones.rightArm) rig.rpmBones.rightArm.rotation.x = 1.15 + stride * 0.45;
            if (rig.rpmBones.leftUpLeg) rig.rpmBones.leftUpLeg.rotation.x = -stride * 0.42;
            if (rig.rpmBones.rightUpLeg) rig.rpmBones.rightUpLeg.rotation.x = stride * 0.42;
          }
        } else {
          rig.group.rotation.y = THREE.MathUtils.damp(rig.group.rotation.y, rig.targetRotY, 6, dt);
          rig.leftLeg.rotation.x = THREE.MathUtils.damp(rig.leftLeg.rotation.x, 0, 8, dt);
          rig.rightLeg.rotation.x = THREE.MathUtils.damp(rig.rightLeg.rotation.x, 0, 8, dt);

          if (emp.place === 'game_area') {
            rig.rightArm.rotation.x = -0.9 + Math.sin(elapsed * 6.5 + idx) * 0.45;
            rig.leftArm.rotation.x = -0.35;
            rig.bodyPivot.position.y = Math.abs(Math.sin(elapsed * 4 + idx)) * 0.07;
          } else if (emp.status === 'working' || emp.isBusyThinking) {
            const workSpeed = emp.isBusyThinking ? 9.5 : 4.2;
            rig.leftArm.rotation.x = -0.82 + Math.sin(elapsed * workSpeed + idx) * 0.14;
            rig.rightArm.rotation.x = -0.82 + Math.cos(elapsed * workSpeed + idx) * 0.14;
            rig.bodyPivot.position.y = Math.sin(elapsed * 2.5 + idx) * 0.022;
            rig.headGroup.rotation.y = Math.sin(elapsed * 1.4 + idx) * 0.16;
          } else {
            rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, -0.15, 5, dt);
            rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, -0.38 + Math.sin(elapsed * 1.6 + idx) * 0.1, 5, dt);
            rig.bodyPivot.position.y = Math.sin(elapsed * 1.8 + idx) * 0.018;
            rig.headGroup.rotation.y = Math.sin(elapsed * 0.9 + idx) * 0.24;
          }

          // TalkingHead Lip-Sync + Natural Blinking (both Procedural & Real TalkingHead GLB!)
          const blinkCycle = (elapsed * 0.28 + idx * 0.37) % 1;
          const blinkVal = blinkCycle > 0.94 ? Math.sin(((blinkCycle - 0.94) / 0.06) * Math.PI) : 0;
          const lipOpen = emp.isSpeaking
            ? 0.2 + Math.abs(Math.sin(elapsed * 16 + idx)) * 0.55 + Math.abs(Math.cos(elapsed * 23)) * 0.25
            : 0;

          // Procedural fallback TalkingHead face
          rig.eyelids.forEach((lid) => {
            lid.scale.y = 0.12 + blinkVal * 1.05;
          });
          rig.mouthMesh.scale.y = emp.isSpeaking ? 1 + lipOpen * 2.4 : 1;
          rig.mouthMesh.scale.x = emp.isSpeaking ? 0.85 + Math.abs(Math.cos(elapsed * 13)) * 0.35 : 1;
          if (emp.isSpeaking) {
            rig.headGroup.rotation.x = Math.sin(elapsed * 11) * 0.1;
          } else {
            rig.headGroup.rotation.x = THREE.MathUtils.damp(rig.headGroup.rotation.x, 0, 6, dt);
          }

          // Real TalkingHead / Ready Player Me GLB Morph Targets + Mixamo Skeletal Animation
          if (rig.rpmRoot) {
            rig.rpmRoot.position.y = (rig.rpmBaseY || 0) + Math.sin(elapsed * 2.2 + idx) * 0.012;
            const b = rig.rpmBones;
            if (b) {
              if (b.leftUpLeg) b.leftUpLeg.rotation.x = THREE.MathUtils.damp(b.leftUpLeg.rotation.x, 0, 7, dt);
              if (b.rightUpLeg) b.rightUpLeg.rotation.x = THREE.MathUtils.damp(b.rightUpLeg.rotation.x, 0, 7, dt);
              if (b.spine) b.spine.rotation.x = Math.sin(elapsed * 1.9 + idx) * 0.025;

              if (emp.place === 'game_area') {
                if (b.rightArm) {
                  b.rightArm.rotation.x = 0.72 + Math.sin(elapsed * 6.5 + idx) * 0.35;
                  b.rightArm.rotation.y = -0.35;
                  b.rightArm.rotation.z = 0.12;
                }
                if (b.leftArm) {
                  b.leftArm.rotation.x = 1.22;
                  b.leftArm.rotation.y = 0.48;
                  b.leftArm.rotation.z = -0.08;
                }
              } else if (emp.status === 'working' || emp.isBusyThinking) {
                const ws = emp.isBusyThinking ? 8.5 : 3.6;
                if (b.leftArm) {
                  b.leftArm.rotation.x = 1.12 + Math.sin(elapsed * ws + idx) * 0.06;
                  b.leftArm.rotation.y = 0.52;
                  b.leftArm.rotation.z = -0.08;
                }
                if (b.rightArm) {
                  b.rightArm.rotation.x = 1.12 + Math.cos(elapsed * ws + idx) * 0.06;
                  b.rightArm.rotation.y = -0.42;
                  b.rightArm.rotation.z = 0.11;
                }
                if (b.leftForeArm) b.leftForeArm.rotation.z = 0.38;
                if (b.rightForeArm) b.rightForeArm.rotation.z = -0.38;
              } else {
                if (b.leftArm) {
                  b.leftArm.rotation.x = THREE.MathUtils.damp(b.leftArm.rotation.x, 1.275, 5, dt);
                  b.leftArm.rotation.y = THREE.MathUtils.damp(b.leftArm.rotation.y, 0.544, 5, dt);
                  b.leftArm.rotation.z = THREE.MathUtils.damp(b.leftArm.rotation.z, -0.092, 5, dt);
                }
                if (b.rightArm) {
                  b.rightArm.rotation.x = THREE.MathUtils.damp(b.rightArm.rotation.x, 1.313, 5, dt);
                  b.rightArm.rotation.y = THREE.MathUtils.damp(b.rightArm.rotation.y, -0.424, 5, dt);
                  b.rightArm.rotation.z = THREE.MathUtils.damp(b.rightArm.rotation.z, 0.131, 5, dt);
                }
                if (b.leftForeArm) b.leftForeArm.rotation.z = THREE.MathUtils.damp(b.leftForeArm.rotation.z, 0.302, 5, dt);
                if (b.rightForeArm) b.rightForeArm.rotation.z = THREE.MathUtils.damp(b.rightForeArm.rotation.z, -0.317, 5, dt);
              }
            }

            if (rig.rpmMorphMeshes && rig.rpmMorphMeshes.length > 0) {
              rig.rpmMorphMeshes.forEach((mesh) => {
                const dict = mesh.morphTargetDictionary;
                const inf = mesh.morphTargetInfluences;
                if (!dict || !inf) return;
                const setMorph = (name: string, val: number) => {
                  if (typeof dict[name] === 'number') inf[dict[name]] = val;
                };
                setMorph('eyeBlinkLeft', blinkVal);
                setMorph('eyeBlinkRight', blinkVal);
                setMorph('mouthSmile', emp.isSpeaking ? 0.28 : 0.16);
                setMorph('mouthSmileLeft', emp.isSpeaking ? 0.28 : 0.16);
                setMorph('mouthSmileRight', emp.isSpeaking ? 0.28 : 0.16);
                setMorph('jawOpen', lipOpen * 0.72);
                setMorph('mouthOpen', lipOpen * 0.65);
                setMorph('viseme_aa', emp.isSpeaking ? Math.max(0, Math.sin(elapsed * 15 + idx)) * 0.75 : 0);
                setMorph('viseme_O', emp.isSpeaking ? Math.max(0, Math.cos(elapsed * 12 + idx)) * 0.58 : 0);
                setMorph('viseme_E', emp.isSpeaking ? Math.max(0, Math.sin(elapsed * 19 + idx)) * 0.45 : 0);
              });
            }
            if (rig.rpmHeadBone) {
              rig.rpmHeadBone.rotation.y = Math.sin(elapsed * 1.1 + idx) * 0.18;
              rig.rpmHeadBone.rotation.x = emp.isSpeaking ? Math.sin(elapsed * 9) * 0.08 : 0;
            }
          }
        }
      });

      renderer.render(scene, camera);
      scheduleNextFrame();
    };

    // Pause render loop automatically when browser tab is hidden and resume smoothly when visible
    let isTabHidden = typeof document !== 'undefined' ? document.hidden : false;
    const scheduleNextFrame = () => {
      if (disposed || isTabHidden) return;
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    const onVisibilityChange = () => {
      if (disposed) return;
      if (document.hidden) {
        isTabHidden = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        frameId = 0;
      } else if (isTabHidden) {
        isTabHidden = false;
        clock.getDelta(); // Flush hidden-tab delta so animations don't jump
        scheduleNextFrame();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    if (!isTabHidden) {
      tick();
    }

    return () => {
      disposed = true;
      isTabHidden = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      resizeObserver.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      controls.dispose();
      envTex.dispose();
      rendererObjRef.current = null;
      keyLightObjRef.current = null;
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) {
            m.material.forEach((mat) => mat.dispose());
          } else if (m.material) {
            m.material.dispose();
          }
        }
      });
      renderer.dispose();
    };
  }, [isAr, walkControlRef]);

  return <div ref={mountRef} className="w-full h-full relative select-none" />;
};

export default VirtualOffice3D;
