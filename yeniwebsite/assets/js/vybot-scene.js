/**
 * VYBot — Yeniden Kullanılabilir 3D Sistem
 * ---------------------------------------------------------------------------
 * Preset'ler:
 *   'core'    — Hero: VYBot çekirdeği (scroll ile dönen 8-gen kristal)
 *   'hexcore' — Mindustry Tarzı 8-Gen 3D Sektör Gezegeni:
 *               Gezegenin kendi yüzeyindeki 8-gen/trapez sektör plakaları doğrudan
 *               tıklanabilir ve üzerine gelince parlar (dışarı taşan disk YOK).
 *   'shield'  — Güvenlik: korumalı çekirdek + 3 savunma halkası
 *   'ambient' — CTA arka planı: partiküller + tek halka, loş
 */

const REDUCED = typeof window !== 'undefined'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const PRESETS = {
  core:    { rings: 0, particles: 140, wire: true, opacity: 1.0, ringOpacity: 0 },
  hexcore: { rings: 0, particles: 110, wire: false, opacity: 1.0, ringOpacity: 0 },
  shield:  { rings: 0, particles: 120, wire: true, opacity: 0.9, ringOpacity: 0 },
  ambient: { rings: 0, particles: 100, wire: false, opacity: 0.45, ringOpacity: 0 },
};

// 8 evenly distributed 3D Region Seeds on the sphere (Voronoi continents)
const REGION_SEEDS = [
  { idx: 0, dir: [0, 0.25, 1],       color: 0x5865f2, rotY: 0,                  rotX: 0.2 },   // 0: Moderasyon
  { idx: 1, dir: [0.85, 0.35, 0.55], color: 0x10b981, rotY: -Math.PI / 4,       rotX: 0.28 },  // 1: Güvenlik
  { idx: 2, dir: [1, -0.2, 0],       color: 0x06b6d4, rotY: -Math.PI / 2,       rotX: -0.15 }, // 2: Müzik
  { idx: 3, dir: [0.7, -0.35, -0.7], color: 0xa855f7, rotY: -(3 * Math.PI) / 4, rotX: -0.25 }, // 3: Seviye & XP
  { idx: 4, dir: [0, 0.25, -1],      color: 0xf59e0b, rotY: -Math.PI,           rotX: 0.2 },   // 4: Ekonomi
  { idx: 5, dir: [-0.85, 0.3, -0.5], color: 0xec4899, rotY: -(5 * Math.PI) / 4, rotX: 0.22 },  // 5: Ticket & Rol
  { idx: 6, dir: [-1, -0.25, 0],     color: 0x3b82f6, rotY: -(3 * Math.PI) / 2, rotX: -0.18 }, // 6: Çekiliş
  { idx: 7, dir: [-0.7, -0.3, 0.7],  color: 0x22d3ee, rotY: -(7 * Math.PI) / 4, rotX: -0.22 }, // 7: Yönetim & Panel
].map((s) => {
  const len = Math.hypot(...s.dir);
  return { ...s, norm: s.dir.map((v) => v / len) };
});

export async function mountScene(container, preset = 'core', options = {}) {
  if (!container) return () => {};

  const conf = PRESETS[preset] || PRESETS.core;
  const isSectorPlanet = preset === 'hexcore';

  let webglOK = false;
  try {
    const test = document.createElement('canvas');
    webglOK = !!(window.WebGLRenderingContext
      && (test.getContext('webgl2') || test.getContext('webgl')));
  } catch (_) { webglOK = false; }

  if (!webglOK) {
    container.querySelector('.scene-fallback')?.classList.add('show');
    return () => {};
  }

  let THREE;
  try {
    THREE = await import('../vendor/three.module.js');
  } catch (err) {
    container.querySelector('.scene-fallback')?.classList.add('show');
    return () => {};
  }

  const width = () => container.clientWidth || 1;
  const height = () => container.clientHeight || 1;

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(width(), height());
  renderer.domElement.setAttribute('aria-hidden', 'true');
  if (isSectorPlanet) {
    renderer.domElement.style.cursor = 'grab';
    renderer.domElement.style.touchAction = 'pan-y';
  }
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, width() / height(), 0.1, 100);
  camera.position.set(0, 0, isSectorPlanet ? 8.4 : 8.2);

  const BLUE = 0x5865f2;
  const CYAN = 0x22d3ee;

  scene.add(new THREE.AmbientLight(0x304878, 1.25));
  const keyLight = new THREE.PointLight(BLUE, 50, 40);
  keyLight.position.set(5, 4, 7);
  scene.add(keyLight);
  const rimLight = new THREE.PointLight(CYAN, 36, 40);
  rimLight.position.set(-6, -3, 5);
  scene.add(rimLight);

  const group = new THREE.Group();
  scene.add(group);

  /* ---------- Mindustry Tarzı 8-Gen Sektör Gezegeni (Flush Yüzey Plakaları) ---------- */
  const sectorTiles = [];
  const disposableGeos = [];
  const disposableMats = [];
  const tileWorldPos = new THREE.Vector3();

  let selectedTileIdx = 0;
  let selectedRegionIdx = 0;
  let hoveredTileIdx = -1;
  let lastHoverPick = 0;
  const tileMeshes = [];                                  // raycaster için mesh önbelleği
  const tilesByRegion = REGION_SEEDS.map(() => []);        // bölge → plaka indeksi (her karede filter yok)
  const pendingTiles = [];                                 // "yakında" plakalar, sadece bunlar nabız atar

  let core = null;
  let wire = null;
  let edgeLines = null;

  if (isSectorPlanet) {
    // Inner dark obsidian core visible through the hexagonal sector seams
    const innerGeo = new THREE.IcosahedronGeometry(1.91, 2);
    const innerMat = new THREE.MeshStandardMaterial({
      color: 0x04070f,
      roughness: 0.9,
      metalness: 0.2,
      flatShading: true,
    });
    core = new THREE.Mesh(innerGeo, innerMat);
    group.add(core);
    disposableGeos.push(innerGeo);
    disposableMats.push(innerMat);

    // Goldberg Polyhedron Dual of Icosahedron(1, 2):
    // Produces 92 true hexagonal/pentagonal 3D sector tiles (80 hexagons + 12 pentagons) — zero rectangles!
    const baseIco = new THREE.IcosahedronGeometry(1, 2);
    const posAttr = baseIco.getAttribute('position');
    const vertMap = new Map();
    const uniqueVerts = [];
    const faceTris = [];

    const keyOf = (x, y, z) =>
      `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;

    const getVertIdx = (x, y, z) => {
      const k = keyOf(x, y, z);
      if (vertMap.has(k)) return vertMap.get(k);
      const idx = uniqueVerts.length;
      uniqueVerts.push(new THREE.Vector3(x, y, z).normalize());
      vertMap.set(k, idx);
      return idx;
    };

    for (let i = 0; i < posAttr.count; i += 3) {
      const a = getVertIdx(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i));
      const b = getVertIdx(posAttr.getX(i + 1), posAttr.getY(i + 1), posAttr.getZ(i + 1));
      const c = getVertIdx(posAttr.getX(i + 2), posAttr.getY(i + 2), posAttr.getZ(i + 2));
      const centroid = new THREE.Vector3()
        .add(uniqueVerts[a])
        .add(uniqueVerts[b])
        .add(uniqueVerts[c])
        .divideScalar(3)
        .normalize();
      const triIdx = faceTris.length;
      faceTris.push({ verts: [a, b, c], centroid });
    }
    baseIco.dispose();

    // Map each unique vertex to its adjacent triangles
    const vertToTris = Array.from({ length: uniqueVerts.length }, () => []);
    faceTris.forEach((tri, tIdx) => {
      tri.verts.forEach((vIdx) => vertToTris[vIdx].push(tIdx));
    });

    const rOuter = 2.03;
    const rInner = 1.92;

    uniqueVerts.forEach((centerNormal, tileIdx) => {
      const adj = vertToTris[tileIdx];
      if (adj.length < 5) return;

      // Tangent basis around centerNormal to sort hexagon corners cyclically
      const ref = Math.abs(centerNormal.y) < 0.9
        ? new THREE.Vector3(0, 1, 0)
        : new THREE.Vector3(1, 0, 0);
      const tangentU = new THREE.Vector3().crossVectors(ref, centerNormal).normalize();
      const tangentV = new THREE.Vector3().crossVectors(centerNormal, tangentU).normalize();

      const corners = adj.map((tIdx) => {
        const c = faceTris[tIdx].centroid;
        const rel = c.clone().sub(centerNormal);
        const angle = Math.atan2(rel.dot(tangentV), rel.dot(tangentU));
        // Inset slightly toward centerNormal so dark seams appear between hexagons
        const dir = centerNormal.clone().lerp(c, 0.89).normalize();
        return { angle, dir };
      }).sort((a, b) => a.angle - b.angle);

      const n = corners.length;
      const positions = [];
      const outerPts = corners.map((c) => c.dir.clone().multiplyScalar(rOuter));
      const innerPts = corners.map((c) => c.dir.clone().multiplyScalar(rInner));
      const topCenter = centerNormal.clone().multiplyScalar(rOuter + 0.012);

      for (let i = 0; i < n; i++) {
        const next = (i + 1) % n;
        const o1 = outerPts[i];
        const o2 = outerPts[next];
        const i1 = innerPts[i];
        const i2 = innerPts[next];

        // Top fan triangle
        positions.push(
          topCenter.x, topCenter.y, topCenter.z,
          o1.x, o1.y, o1.z,
          o2.x, o2.y, o2.z
        );
        // Side bevel quad (2 tris)
        positions.push(
          i1.x, i1.y, i1.z,  o1.x, o1.y, o1.z,  o2.x, o2.y, o2.z,
          i1.x, i1.y, i1.z,  o2.x, o2.y, o2.z,  i2.x, i2.y, i2.z
        );
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.computeVertexNormals();

      const mat = new THREE.MeshStandardMaterial({
        color: 0x0d1c3d,
        emissive: BLUE,
        emissiveIntensity: 0.14,
        metalness: 0.55,
        roughness: 0.3,
        flatShading: true,
      });

      const mesh = new THREE.Mesh(geo, mat);
      // Assign to nearest 3D Region Seed (Voronoi continent on the planet)
      let regionIdx = 0;
      let bestDot = -Infinity;
      for (const seed of REGION_SEEDS) {
        const d =
          centerNormal.x * seed.norm[0] +
          centerNormal.y * seed.norm[1] +
          centerNormal.z * seed.norm[2];
        if (d > bestDot) {
          bestDot = d;
          regionIdx = seed.idx;
        }
      }
      mesh.userData.tileIdx = tileIdx;
      mesh.userData.featureIdx = regionIdx;

      const edgeGeo = new THREE.EdgesGeometry(geo, 24);
      const edgeMat = new THREE.LineBasicMaterial({
        color: REGION_SEEDS[regionIdx].color,
        transparent: true,
        opacity: 0.45,
      });
      mesh.add(new THREE.LineSegments(edgeGeo, edgeMat));

      group.add(mesh);
      disposableGeos.push(geo, edgeGeo);
      disposableMats.push(mat, edgeMat);

      sectorTiles.push({
        mesh,
        mat,
        edgeMat,
        normalDir: centerNormal.clone(),
        tileIdx,
        featureIdx: regionIdx,
        regionColor: REGION_SEEDS[regionIdx].color,
        isPending: false,
        localIdx: 0,
        isCap: false,
      });
    });
  } else {
    /* Hero / Shield / Ambient 8-gen kristal çekirdek */
    const coreGeo = new THREE.SphereGeometry(1.55, 8, 4);
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x0d1d3d,
      metalness: 0.62,
      roughness: 0.3,
      flatShading: true,
      emissive: 0x0a2a66,
      emissiveIntensity: 0.38,
      transparent: true,
      opacity: conf.opacity,
    });
    core = new THREE.Mesh(coreGeo, coreMat);
    group.add(core);
    disposableGeos.push(coreGeo);
    disposableMats.push(coreMat);

    if (preset === 'core') {
      const eGeo = new THREE.EdgesGeometry(coreGeo, 1);
      const eMat = new THREE.LineBasicMaterial({ color: CYAN, transparent: true, opacity: 0.35 });
      edgeLines = new THREE.LineSegments(eGeo, eMat);
      group.add(edgeLines);
      disposableGeos.push(eGeo);
      disposableMats.push(eMat);
    }

    if (conf.wire) {
      const wireGeo = new THREE.SphereGeometry(2.08, 8, 3);
      const wireMat = new THREE.MeshBasicMaterial({
        color: BLUE, wireframe: true, transparent: true, opacity: 0.14,
      });
      wire = new THREE.Mesh(wireGeo, wireMat);
      group.add(wire);
      disposableGeos.push(wireGeo);
      disposableMats.push(wireMat);
    }
  }

  if (isSectorPlanet && sectorTiles.length) {
    // Assign local index per region; outer/extra tiles beyond implemented count become "pending/upcoming" (gray & blinking)
    const implementedCounts = options.implementedCounts || [7, 7, 4, 3, 5, 3, 2, 5];
    const regionCounters = new Array(REGION_SEEDS.length).fill(0);
    sectorTiles.forEach((t) => {
      const idxInRegion = regionCounters[t.featureIdx]++;
      t.localIdx = idxInRegion;
      const liveLimit = implementedCounts[t.featureIdx] ?? 4;
      t.isPending = idxInRegion >= liveLimit;
      t.mesh.userData.isPending = t.isPending;
      tileMeshes.push(t.mesh);
      tilesByRegion[t.featureIdx].push(t);
      if (t.isPending) pendingTiles.push(t);
    });

    const front = sectorTiles.find((t) => t.featureIdx === 0 && !t.isPending) || sectorTiles[0];
    selectedTileIdx = front.tileIdx;
    selectedRegionIdx = front.featureIdx;
  }

  // Tek bir plakayı mevcut seçim/hover/nabız durumuna göre boyar.
  function paintTile(t, pulse) {
    const isSelTile = t.tileIdx === selectedTileIdx;
    const isSelRegion = t.featureIdx === selectedRegionIdx;
    const isHovTile = t.tileIdx === hoveredTileIdx;

    const lift = isSelTile ? 0.085 : isSelRegion ? 0.035 : isHovTile ? 0.03 : 0;
    t.mesh.position.copy(t.normalDir).multiplyScalar(lift);

    if (t.isPending) {
      // Upcoming/pending features: gray and blinking/pulsing
      const phase = 0.5 + 0.5 * Math.sin(pulse + t.tileIdx * 0.7);
      if (isSelTile) {
        t.mat.color.setHex(0x475569);
        t.mat.emissive.setHex(0x94a3b8);
        t.mat.emissiveIntensity = 0.45 + phase * 0.35;
        t.edgeMat.color.setHex(0xf1f5f9);
        t.edgeMat.opacity = 0.95;
      } else if (isHovTile) {
        t.mat.color.setHex(0x3f4c5e);
        t.mat.emissive.setHex(0x94a3b8);
        t.mat.emissiveIntensity = 0.4;
        t.edgeMat.color.setHex(0xe2e8f0);
        t.edgeMat.opacity = 0.85;
      } else {
        t.mat.color.setHex(0x283244);
        t.mat.emissive.setHex(0x64748b);
        t.mat.emissiveIntensity = 0.12 + phase * 0.14;
        t.edgeMat.color.setHex(0x94a3b8);
        t.edgeMat.opacity = 0.34 + phase * 0.24;
      }
      return;
    }

    if (isSelTile) {
      t.mat.color.setHex(0x1e3a8a);
      t.mat.emissive.setHex(t.regionColor);
      t.mat.emissiveIntensity = 0.9;
      t.edgeMat.color.setHex(0xffffff);
      t.edgeMat.opacity = 1.0;
    } else if (isSelRegion) {
      t.mat.color.setHex(0x132859);
      t.mat.emissive.setHex(t.regionColor);
      t.mat.emissiveIntensity = 0.45;
      t.edgeMat.color.setHex(t.regionColor);
      t.edgeMat.opacity = 0.92;
    } else if (isHovTile) {
      t.mat.color.setHex(0x162b5c);
      t.mat.emissive.setHex(CYAN);
      t.mat.emissiveIntensity = 0.4;
      t.edgeMat.color.setHex(CYAN);
      t.edgeMat.opacity = 0.85;
    } else {
      t.mat.color.setHex(0x091229);
      t.mat.emissive.setHex(t.regionColor);
      t.mat.emissiveIntensity = 0.08;
      t.edgeMat.color.setHex(t.regionColor);
      t.edgeMat.opacity = 0.24;
    }
  }

  function refreshTileVisuals(blinkPulse = 0.5) {
    if (!isSectorPlanet) return;
    for (const t of sectorTiles) paintTile(t, blinkPulse);
  }

  // Kare başına yalnızca "yakında" plakaların nabzı yenilenir; diğerleri durum değişince boyanır.
  function pulsePendingTiles(blinkPulse) {
    for (let i = 0; i < pendingTiles.length; i++) paintTile(pendingTiles[i], blinkPulse);
  }

  refreshTileVisuals();

  /* Yörünge halkaları (8-gen ince yörünge) */
  const rings = [];
  for (let i = 0; i < conf.rings; i++) {
    const r = (isSectorPlanet ? 2.55 : 2.6) + i * 0.48;
    const geo = new THREE.TorusGeometry(r, 0.01, 6, 8);
    const mat = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? BLUE : CYAN,
      transparent: true,
      opacity: conf.ringOpacity * (1 - i * 0.22),
    });
    const ring = new THREE.Mesh(geo, mat);
    ring.rotation.x = Math.PI / 2.6 + i * 0.5;
    ring.rotation.y = i * 0.7;
    rings.push(ring);
    group.add(ring);
    disposableGeos.push(geo);
    disposableMats.push(mat);
  }

  /* Partikül alanı */
  const N = conf.particles;
  const pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const radius = 3.1 + Math.random() * 2.4;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    pos[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    pos[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta) * 0.72;
    pos[i * 3 + 2] = radius * Math.cos(phi);
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pMat = new THREE.PointsMaterial({
    color: 0x9fc4ff,
    size: 0.028,
    transparent: true,
    opacity: 0.5,
    sizeAttenuation: true,
    depthWrite: false,
  });
  const points = new THREE.Points(pGeo, pMat);
  group.add(points);
  disposableGeos.push(pGeo);
  disposableMats.push(pMat);

  /* ---------- Etkileşim: Raycasting, Sürükle-Döndür & Scroll ---------- */
  const raycaster = isSectorPlanet ? new THREE.Raycaster() : null;
  const rayNdc = new THREE.Vector2();

  let isDragging = false;
  let dragPrevX = 0;
  let dragPrevY = 0;
  let dragMoved = 0;
  let dragRotY = 0;
  let dragRotX = 0;
  let targetDragRotY = 0;
  let targetDragRotX = 0.14;
  let manualMode = false;
  let idleYaw = 0;

  let scrollProgress = 0;
  let scrollMax = 1;
  // scrollHeight her scroll olayında okunursa zorunlu yeniden düzen (reflow) tetikler; bir kez ölçülür.
  const measureScroll = () => {
    scrollMax = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  };
  const onScroll = () => {
    scrollProgress = Math.max(0, Math.min(1, window.scrollY / scrollMax));
  };
  measureScroll();
  onScroll();
  if (!REDUCED) window.addEventListener('scroll', onScroll, { passive: true });
  // Yazı tipi/görsel yüklenince sayfa yüksekliği değişir; önbelleklenen ölçü o zaman tazelenir.
  const scrollRO = 'ResizeObserver' in window
    ? new ResizeObserver(() => { measureScroll(); onScroll(); })
    : null;
  if (scrollRO) scrollRO.observe(document.documentElement);

  const pickSectorAt = (clientX, clientY) => {
    if (!raycaster) return null;
    const rect = renderer.domElement.getBoundingClientRect();
    rayNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    rayNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(rayNdc, camera);
    const hits = raycaster.intersectObjects(tileMeshes, false);
    if (hits.length > 0 && typeof hits[0].object.userData.tileIdx === 'number') {
      return {
        tileIdx: hits[0].object.userData.tileIdx,
        featureIdx: hits[0].object.userData.featureIdx,
      };
    }
    return null;
  };

  const notifyActive = (featureIdx, tileIdx) => {
    if (typeof options.onActiveChange !== 'function') return;
    const regionTiles = tilesByRegion[featureIdx] || [];
    const localIdx = Math.max(0, regionTiles.findIndex((t) => t.tileIdx === tileIdx));
    options.onActiveChange(featureIdx, tileIdx, localIdx, regionTiles.length);
  };

  const selectFeatureOrTile = (featureIdx, tileIdx = -1, rotateToFront = false) => {
    const fIdx = Math.max(0, Math.min(REGION_SEEDS.length - 1, featureIdx));
    selectedRegionIdx = fIdx;
    if (tileIdx >= 0) {
      selectedTileIdx = tileIdx;
    } else {
      const match = sectorTiles.find((t) => t.featureIdx === fIdx);
      if (match) selectedTileIdx = match.tileIdx;
    }
    refreshTileVisuals();
    if (rotateToFront) {
      manualMode = true;
      const s = REGION_SEEDS[fIdx];
      const scrollYaw = scrollProgress * Math.PI * 3.0;
      targetDragRotY = s.rotY - scrollYaw;
      targetDragRotX = s.rotX;
    }
    notifyActive(fIdx, selectedTileIdx);
  };

  const onCanvasDown = (e) => {
    if (!isSectorPlanet) return;
    isDragging = true;
    dragPrevX = e.clientX;
    dragPrevY = e.clientY;
    dragMoved = 0;
    renderer.domElement.style.cursor = 'grabbing';
    renderer.domElement.setPointerCapture?.(e.pointerId);
  };

  const onCanvasMove = (e) => {
    if (!isSectorPlanet) return;
    if (isDragging) {
      manualMode = true;
      const dx = e.clientX - dragPrevX;
      const dy = e.clientY - dragPrevY;
      dragMoved += Math.abs(dx) + Math.abs(dy);
      dragPrevX = e.clientX;
      dragPrevY = e.clientY;
      targetDragRotY += dx * 0.011;
      targetDragRotX = Math.max(-1.05, Math.min(1.05, targetDragRotX + dy * 0.009));
    } else if (e.target === renderer.domElement) {
      // Hover seçimi ~55 ms'de bir: her pointermove'da 92 plaka ışın testi yapılmasın.
      const pickNow = e.timeStamp || performance.now();
      if (pickNow - lastHoverPick < 55) return;
      lastHoverPick = pickNow;
      const hit = pickSectorAt(e.clientX, e.clientY);
      const hitTile = hit ? hit.tileIdx : -1;
      if (hitTile !== hoveredTileIdx) {
        hoveredTileIdx = hitTile;
        renderer.domElement.style.cursor = hitTile >= 0 ? 'pointer' : 'grab';
        refreshTileVisuals();
      }
    }
  };

  const onCanvasUp = (e) => {
    if (!isDragging) return;
    isDragging = false;
    renderer.domElement.releasePointerCapture?.(e.pointerId);
    if (dragMoved < 8) {
      const hit = pickSectorAt(e.clientX, e.clientY);
      if (hit) {
        selectFeatureOrTile(hit.featureIdx, hit.tileIdx, false);
      }
    }
    renderer.domElement.style.cursor = hoveredTileIdx >= 0 ? 'pointer' : 'grab';
  };

  const onContextMenu = (e) => e.preventDefault();

  if (isSectorPlanet) {
    renderer.domElement.addEventListener('pointerdown', onCanvasDown);
    renderer.domElement.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('pointermove', onCanvasMove, { passive: true });
    window.addEventListener('pointerup', onCanvasUp);
  }

  const onResize = () => {
    camera.aspect = width() / height();
    camera.updateProjectionMatrix();
    renderer.setSize(width(), height());
    measureScroll();
    onScroll();
  };
  window.addEventListener('resize', onResize);

  let running = false;
  let visible = true;
  let rafId = 0;
  let last = 0;
  let lastScrollCheck = scrollProgress;

  function updateFrontSectorOnMotion() {
    if (!isSectorPlanet || !sectorTiles.length) return;
    let bestTile = sectorTiles[0];
    let bestZ = -Infinity;
    for (const t of sectorTiles) {
      if (t.isCap) continue;
      tileWorldPos.copy(t.normalDir).multiplyScalar(2.0).applyMatrix4(group.matrixWorld);
      if (tileWorldPos.z > bestZ) {
        bestZ = tileWorldPos.z;
        bestTile = t;
      }
    }
    if (bestTile.tileIdx !== selectedTileIdx) {
      selectedTileIdx = bestTile.tileIdx;
      selectedRegionIdx = bestTile.featureIdx;
      refreshTileVisuals();
      notifyActive(bestTile.featureIdx, bestTile.tileIdx);
    }
  }

  const projVec = new THREE.Vector3();

  function emitActiveSectorProjection() {
    if (!isSectorPlanet || typeof options.onProject !== 'function') return;
    const activeTile = sectorTiles.find((t) => t.tileIdx === selectedTileIdx) || sectorTiles[0];
    if (!activeTile) return;
    projVec.copy(activeTile.normalDir).multiplyScalar(2.06).applyMatrix4(group.matrixWorld);
    projVec.project(camera);
    const w = width();
    const h = height();
    options.onProject({
      x: (projVec.x * 0.5 + 0.5) * w,
      y: (-projVec.y * 0.5 + 0.5) * h,
      z: projVec.z,
      w,
      h,
    });
  }

  function frame(now) {
    rafId = 0;
    if (!running) return;
    last = now;

    if (isSectorPlanet) {
      // No idle auto-rotation: only rotate when the user scrolls or drags
      const prevDragY = dragRotY;
      dragRotY += (targetDragRotY - dragRotY) * 0.09;
      dragRotX += (targetDragRotX - dragRotX) * 0.09;

      const scrollYaw = scrollProgress * Math.PI * 3.0;
      group.rotation.y = dragRotY + scrollYaw;
      group.rotation.x = dragRotX + Math.sin(scrollProgress * Math.PI * 2) * 0.16;
      group.rotation.z = 0;
      group.updateMatrixWorld(true);

      const movedByScroll = Math.abs(scrollProgress - lastScrollCheck) > 0.002;
      const movedByDrag = isDragging || Math.abs(dragRotY - prevDragY) > 0.004;
      if (movedByScroll || movedByDrag) {
        lastScrollCheck = scrollProgress;
        if (dragMoved >= 8 || movedByScroll) {
          updateFrontSectorOnMotion();
        }
      }
      if (!REDUCED) {
        pulsePendingTiles(now * 0.0014);
      }
    } else {
      const heroScrollRatio = Math.min(1.5, window.scrollY / Math.max(1, window.innerHeight));
      group.rotation.y = heroScrollRatio * 2.4;
      group.rotation.x = heroScrollRatio * 0.55;
      group.position.y = -Math.min(1, heroScrollRatio) * 0.75;
      group.rotation.z = 0;
    }

    camera.position.x = 0;
    camera.position.y = 0;
    camera.lookAt(0, 0, 0);

    renderer.render(scene, camera);
    if (isSectorPlanet) emitActiveSectorProjection();
    if (running) rafId = requestAnimationFrame(frame);
  }

  function start() {
    if (!running && visible) { running = true; last = 0; rafId = requestAnimationFrame(frame); }
  }
  function stop() {
    running = false;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  }

  let sceneIO = null;
  const onVisibility = () => {
    if (document.hidden) stop(); else start();
  };

  if (REDUCED) {
    renderer.render(scene, camera);
  } else {
    if ('IntersectionObserver' in window) {
      sceneIO = new IntersectionObserver((entries) => {
        visible = entries[0].isIntersecting;
        if (visible) start(); else stop();
      }, { threshold: 0.02 });
      sceneIO.observe(container);
    }
    document.addEventListener('visibilitychange', onVisibility);
    start();
  }

  function dispose() {
    stop();
    window.removeEventListener('resize', onResize);
    window.removeEventListener('scroll', onScroll);
    document.removeEventListener('visibilitychange', onVisibility);
    if (sceneIO) { sceneIO.disconnect(); sceneIO = null; }
    if (scrollRO) { scrollRO.disconnect(); }
    if (isSectorPlanet) {
      renderer.domElement.removeEventListener('pointerdown', onCanvasDown);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('pointermove', onCanvasMove);
      window.removeEventListener('pointerup', onCanvasUp);
    }
    disposableGeos.forEach((g) => g.dispose());
    disposableMats.forEach((m) => m.dispose());
    renderer.dispose();
    renderer.domElement.remove();
  }

  dispose.focusIndex = (idx) => selectFeatureOrTile(idx, -1, true);
  dispose.setChapter = (idx) => {
    const fIdx = Math.max(0, Math.min(REGION_SEEDS.length - 1, idx));
    selectedRegionIdx = fIdx;
    const match = sectorTiles.find((t) => t.featureIdx === fIdx);
    if (match) selectedTileIdx = match.tileIdx;
    refreshTileVisuals();
  };

  return dispose;
}
