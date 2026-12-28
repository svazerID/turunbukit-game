(() => {
  // Downhill SF: kota DataSF diekstrusi dari polygon asli, skater humanoid prosedural
  // (kaos putih, celana gelap, helm oranye), pencahayaan sore, jalan bata Lombard + aspal Powell.
  const T = window.__T;
  const {
    Scene, Color, Fog, PerspectiveCamera, WebGLRenderer, ACESFilmicToneMapping, PCFShadowMap,
    SRGBColorSpace, RepeatWrapping, CanvasTexture, HemisphereLight, DirectionalLight,
    BackSide, DoubleSide, Group, Mesh, MeshStandardMaterial, BoxGeometry, PlaneGeometry,
    CylinderGeometry, SphereGeometry, BufferGeometry, BufferAttribute, Vector3, Matrix4,
    Quaternion, Euler, InstancedMesh, Object3D, Shape, ShapeGeometry
  } = T;

  const $ = (id) => document.getElementById(id);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  let seed = 20261228;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 2147483647) / 2147483647;

  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  $('gl').appendChild(renderer.domElement);

  const scene = new Scene();
  scene.background = new Color(0x9bc2e0);
  scene.fog = new Fog(0xbfd4e4, 160, 760);
  const camera = new PerspectiveCamera(57, innerWidth / innerHeight, 0.1, 3000);

  // Langit sore dengan matahari & awan tipis
  scene.add(new Mesh(new SphereGeometry(2200, 28, 14), new T.ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `varying vec3 vP; void main(){
      vec3 d=normalize(vP); float h=d.y;
      vec3 top=vec3(0.24,0.48,0.78), mid=vec3(0.62,0.77,0.90), low=vec3(0.97,0.84,0.68);
      vec3 c=h<0.02?mix(low,mid,smoothstep(-0.10,0.02,h)):mix(mid,top,smoothstep(0.02,0.75,h));
      vec3 sun=normalize(vec3(-0.62,0.42,0.28));
      float s=max(dot(d,sun),0.0);
      c+=vec3(1.0,0.80,0.50)*pow(s,220.0)*1.7+vec3(1.0,0.87,0.70)*pow(s,10.0)*0.18;
      float cl=sin(d.x*9.0+sin(d.z*5.0))*sin(d.z*7.0+d.x*3.0);
      c+=vec3(0.14)*smoothstep(0.35,0.88,cl)*smoothstep(0.05,0.45,h)*(1.0-smoothstep(0.55,0.9,h));
      gl_FragColor=vec4(c,1.0); }`
  })));

  // IBL prosedural: pantulan lembut pada material PBR
  {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128;
    const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, '#d4e7ff'); gr.addColorStop(0.48, '#f3f3f2');
    gr.addColorStop(0.52, '#a3aeb8'); gr.addColorStop(1, '#6c6f74');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 128);
    const sg = g.createRadialGradient(60, 34, 2, 60, 34, 52);
    sg.addColorStop(0, 'rgba(255,244,218,0.95)'); sg.addColorStop(1, 'rgba(255,244,218,0)');
    g.fillStyle = sg; g.fillRect(0, 0, 256, 128);
    const env = new CanvasTexture(c); env.mapping = 302; env.colorSpace = SRGBColorSpace;
    scene.environment = env; scene.environmentIntensity = 0.28;
  }
  scene.add(new HemisphereLight(0xd9ecff, 0x7b6650, 1.05));
  const sun = new DirectionalLight(0xffdca8, 3.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -44; sun.shadow.camera.right = 44;
  sun.shadow.camera.top = 44; sun.shadow.camera.bottom = -44;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 210;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.025;
  scene.add(sun, sun.target);
  const fill = new DirectionalLight(0xcfe2ff, 0.75);
  scene.add(fill, fill.target);

  function tex(w, h, paint, rx = 1, ry = 1) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    paint(c.getContext('2d'), w, h);
    const t = new CanvasTexture(c);
    t.wrapS = t.wrapT = RepeatWrapping;
    t.colorSpace = SRGBColorSpace;
    t.repeat.set(rx, ry);
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return t;
  }

  const brickTex = tex(512, 512, (g, w, h) => {
    g.fillStyle = '#8d3e2c'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 16; r++) for (let c = 0; c < 8; c++) {
      const x = c * 64 + (r % 2 ? 32 : 0) - 32, y = r * 32, v = rnd();
      g.fillStyle = `rgb(${145 + v * 52 | 0},${60 + v * 32 | 0},${43 + v * 24 | 0})`;
      g.fillRect(x + 2, y + 2, 60, 28);
      g.fillStyle = 'rgba(255,220,190,.10)'; g.fillRect(x + 2, y + 2, 60, 3);
      g.fillStyle = 'rgba(0,0,0,.14)'; g.fillRect(x + 2, y + 27, 60, 3);
    }
    for (let i = 0; i < 2000; i++) {
      g.fillStyle = `rgba(${30 + rnd() * 40 | 0},${20 + rnd() * 20 | 0},15,.10)`;
      g.fillRect(rnd() * w, rnd() * h, 2, 2);
    }
  }, 2, 2);
  const asphaltTex = tex(512, 512, (g, w, h) => {
    g.fillStyle = '#45474b'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      g.fillStyle = `rgba(25,26,28,${0.03 + rnd() * 0.07})`;
      g.beginPath(); g.ellipse(rnd() * w, rnd() * h, 15 + rnd() * 70, 7 + rnd() * 28, rnd() * 3.14, 0, 6.28); g.fill();
    }
    for (let i = 0; i < 9000; i++) {
      const v = 90 + rnd() * 90 | 0;
      g.fillStyle = `rgba(${v},${v},${v + 5},.16)`;
      g.fillRect(rnd() * w, rnd() * h, 1.5, 1.5);
    }
  }, 3, 3);
  const concreteTex = tex(512, 512, (g, w, h) => {
    g.fillStyle = '#cbc6bc'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4500; i++) {
      const v = 100 + rnd() * 70 | 0;
      g.fillStyle = `rgba(${v},${v - 5},${v - 12},.14)`;
      g.fillRect(rnd() * w, rnd() * h, 2, 2);
    }
    g.strokeStyle = 'rgba(80,76,70,.34)'; g.lineWidth = 3;
    for (let i = 0; i <= 4; i++) {
      g.beginPath(); g.moveTo(i * 128, 0); g.lineTo(i * 128, h); g.stroke();
      g.beginPath(); g.moveTo(0, i * 128); g.lineTo(w, i * 128); g.stroke();
    }
  }, 6, 6);
  const stuccoTex = tex(256, 256, (g, w, h) => {
    g.fillStyle = '#f2eee4'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2200; i++) {
      const v = 185 + rnd() * 55 | 0;
      g.fillStyle = `rgba(${v},${v - 4},${v - 10},.12)`;
      g.fillRect(rnd() * w, rnd() * h, 2, 2);
    }
  });
  const leafTex = tex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) {
      const x = w * (0.12 + rnd() * 0.76), y = h * (0.12 + rnd() * 0.76);
      const a = 14 + rnd() * 24, b = 6 + rnd() * 9, r = rnd() * 6.28;
      g.save(); g.translate(x, y); g.rotate(r);
      g.fillStyle = `rgb(${58 + rnd() * 60 | 0},${112 + rnd() * 64 | 0},${40 + rnd() * 38 | 0})`;
      g.beginPath(); g.moveTo(-a, 0); g.quadraticCurveTo(0, -b, a, 0); g.quadraticCurveTo(0, b, -a, 0); g.fill();
      g.strokeStyle = 'rgba(24,50,18,.45)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(-a * .8, 0); g.lineTo(a * .8, 0); g.stroke();
      g.restore();
    }
  });
  const hydrangeaTex = tex(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 22; i++) {
      const x = w * (0.18 + rnd() * 0.64), y = h * (0.18 + rnd() * 0.64), r = 6 + rnd() * 7;
      for (let p = 0; p < 4; p++) {
        const a = p * 1.57 + rnd() * .3;
        g.fillStyle = `rgba(${232 + rnd() * 22 | 0},${238 + rnd() * 17 | 0},${244 + rnd() * 11 | 0},.96)`;
        g.beginPath(); g.ellipse(x + Math.cos(a) * r * .55, y + Math.sin(a) * r * .55, r * .55, r * .42, a, 0, 6.28); g.fill();
      }
      g.fillStyle = 'rgba(210,180,120,.9)'; g.beginPath(); g.arc(x, y, 1.5, 0, 6.28); g.fill();
    }
  });

  const mat = (o) => new MeshStandardMaterial(o);
  const M = {
    brick: mat({ map: brickTex, roughness: .92 }),
    asphalt: mat({ map: asphaltTex, roughness: .95 }),
    concrete: mat({ map: concreteTex, roughness: .92 }),
    stucco: mat({ map: stuccoTex, roughness: .9 }),
    leaf: mat({ map: leafTex, alphaTest: .35, side: DoubleSide, roughness: .9 }),
    flower: mat({ map: hydrangeaTex, alphaTest: .35, side: DoubleSide, roughness: .8 }),
    bark: mat({ color: 0x6b4e35, roughness: 1 }),
    metal: mat({ color: 0x2b3036, roughness: .4, metalness: .7 }),
    white: mat({ color: 0xf2efe8, roughness: .8 }),
    yellow: mat({ color: 0xf2c14e, roughness: .8 }),
    wood: mat({ color: 0xb8763e, roughness: .68 }),
    grip: mat({ color: 0x202124, roughness: 1 }),
    wheel: mat({ color: 0xe8d8a8, roughness: .5 })
  };

  let route, corridor;
  const sample = (s) => {
    s = clamp(s, 0, route.meta.total_m - .01);
    let lo = 0, hi = route.s.length - 1;
    while (lo < hi - 1) { const mid = lo + hi >> 1; if (route.s[mid] <= s) lo = mid; else hi = mid; }
    const i = lo, d = Math.max(.001, route.s[i + 1] - route.s[i]);
    const a = clamp((s - route.s[i]) / d, 0, 1);
    const p0 = route.pts[i], p1 = route.pts[i + 1];
    const cut = p1[3] === 'cut';
    const x = cut ? p0[0] : lerp(p0[0], p1[0], a);
    const y = cut ? p0[2] : lerp(p0[2], p1[2], a);
    const z = cut ? p0[1] : lerp(p0[1], p1[1], a);
    let segA = i, segB = i;
    while (segA > 0 && route.pts[segA][3] !== 'cut') segA--;
    while (segB < route.pts.length - 1 && route.pts[segB + 1][3] !== 'cut') segB++;
    const f = Math.max(segA, i - 3), g = Math.min(segB, i + 4);
    const tx = route.pts[g][0] - route.pts[f][0], tz = route.pts[g][1] - route.pts[f][1];
    const tl = Math.hypot(tx, tz) || 1;
    return { x, y, z, tx: tx / tl, tz: tz / tl, lx: tz / tl, lz: -tx / tl };
  };
  const at = (s, lat = 0, dy = 0) => {
    const p = sample(s);
    return new Vector3(p.x + p.lx * lat, p.y + dy, p.z + p.lz * lat);
  };
  const ribbon = (pts, halfW, yOff, uvScale = .18) => {
    const pos = [], uv = [], idx = [];
    let dist = 0;
    for (let i = 0; i < pts.length; i++) {
      if (i && Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) > 25) continue;
      if (!Number.isFinite(pts[i][0] + pts[i][1] + pts[i][2])) continue;
      const p = pts[Math.max(0, i - 1)], n = pts[Math.min(pts.length - 1, i + 1)];
      const dx = n[0] - p[0], dz = n[1] - p[1], l = Math.hypot(dx, dz) || 1;
      const nx = -dz / l * halfW, nz = dx / l * halfW;
      if (i) {
        const k = pos.length / 3;
        dist += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        pos.push(pts[i][0] + nx, pts[i][2] + yOff, pts[i][1] + nz);
        pos.push(pts[i][0] - nx, pts[i][2] + yOff, pts[i][1] - nz);
        uv.push(0, dist * uvScale, 1, dist * uvScale);
        idx.push(k - 2, k, k - 1, k - 1, k, k + 1);
      } else {
        pos.push(pts[0][0] + nx, pts[0][2] + yOff, pts[0][1] + nz);
        pos.push(pts[0][0] - nx, pts[0][2] + yOff, pts[0][1] - nz);
        uv.push(0, 0, 1, 0);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    g.setIndex(idx); g.computeVertexNormals();
    const n = g.attributes.normal.array;
    for (let i = 1; i < n.length; i += 3) n[i] = Math.abs(n[i]);
    return g;
  };
  const centerPts = (s0, s1, step, lat = 0) => {
    const o = [];
    for (let s = s0; s <= s1; s += step) { const p = sample(s); o.push([p.x + p.lx * lat, p.z + p.lz * lat, p.y]); }
    return o;
  };
  const box = (w, h, d, material, pos, yaw = 0, cast = true) => {
    const m = new Mesh(new BoxGeometry(w, h, d), material);
    m.position.copy(pos); m.rotation.y = yaw;
    m.castShadow = cast; m.receiveShadow = true;
    scene.add(m); return m;
  };
  const addMesh = (g, m, cast = false) => {
    const o = new Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; scene.add(o); return o;
  };

  // --- DEM medan kota (offset Powell sesuai DataSF) ---
  const terrainMesh = (zone) => {
    const zd = corridor.zones[zone], t = zd.terrain;
    const sx = zd.size_m[0], sz = zd.size_m[1], nx = t.nx, ny = t.ny;
    const ox = zone === 'powell' ? 760 : 0, oz = zone === 'powell' ? -520 : 0;
    const pos = [], idx = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      pos.push(i * sx / (nx - 1) - sx / 2 + ox, t.elev_m[j][i] - .72, j * sz / (ny - 1) - sz / 2 + oz);
    }
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setIndex(idx); g.computeVertexNormals();
    const n = g.attributes.normal.array;
    for (let i = 1; i < n.length; i += 3) n[i] = Math.abs(n[i]);
    // UV dunia supaya tekstur beton tidak meregang
    const uv = [];
    for (let k = 0; k < pos.length; k += 3) uv.push(pos[k] * .04, pos[k + 2] * .04);
    g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    addMesh(g, mat({ map: concreteTex, color: 0xcecbc2, roughness: 1, side: DoubleSide }));
  };

  // --- Gedung diekstrusi dari polygon asli (bukan bounding box) ---
  const buildCity = (zone) => {
    const z = corridor.zones[zone];
    const ox = zone === 'powell' ? 760 : 0, oz = zone === 'powell' ? -520 : 0;
    const palette = [0xd9c3a3, 0xbfcfd8, 0xe3ddd1, 0xc88f6b, 0xa7c1d4, 0xd8b9a0, 0xf0e9dd, 0xb9755a, 0xe8dcd0, 0xc5a88d];
    const winMat = mat({ color: 0x2c4252, roughness: .22, metalness: .35 });
    const winGeo = new BoxGeometry(.9, 1.2, .08);
    const frameGeo = new BoxGeometry(1.06, 1.36, .05);
    const frameMat = mat({ color: 0xf2efe7, roughness: .85 });
    const winInstances = [];
    const frameInstances = [];
    // Dinding & atap digabung jadi satu mesh per zona (hemat draw call)
    const wPos = [], wUv = [], wCol = [], wIdx = [];
    const rPos = [], rCol = [], rIdx = [];
    const tmpCol = new Color();
    for (const b of z.buildings) {
      const ring = b.rings[0];
      if (!ring || ring.length < 3) continue;
      const h = b.height_m;
      if (h < 3) continue;
      const base = Math.min(b.ground_m, b.dem_ground_m) - 2;
      const top = b.ground_m + h;
      const shape = new Shape();
      let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
      ring.forEach((p, i) => {
        const x = p[0] + ox, y = p[1] + oz;
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minZ = Math.min(minZ, y); maxZ = Math.max(maxZ, y);
        if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
      });
      shape.closePath();
      const geo = new ShapeGeometry(shape);
      // ShapeGeometry berada di XY; bangun dinding dari ring polygon, ekstrusi vertikal manual
      const col = palette[(rnd() * palette.length) | 0];
      tmpCol.set(col);
      const vBase = wPos.length / 3;
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i], q = ring[(i + 1) % ring.length];
        const x0 = p[0] + ox, z0 = p[1] + oz, x1 = q[0] + ox, z1 = q[1] + oz;
        const len = Math.hypot(x1 - x0, z1 - z0);
        const k = wPos.length / 3;
        wPos.push(x0, base, z0, x1, base, z1, x1, top, z1, x0, top, z0);
        wUv.push(0, 0, len * .18, 0, len * .18, (top - base) * .18, 0, (top - base) * .18);
        for (let c = 0; c < 4; c++) wCol.push(tmpCol.r, tmpCol.g, tmpCol.b);
        wIdx.push(k, k + 1, k + 2, k, k + 2, k + 3);
      }

      // Atap datar mengikuti polygon (normal ke atas)
      const cap = new ShapeGeometry(shape);
      const ra = cap.attributes.position, rBase = rPos.length / 3;
      for (let i = 0; i < ra.count; i++) {
        rPos.push(ra.getX(i), top + .05, ra.getY(i));
        rCol.push(0.93, 0.91, 0.87);
      }
      if (cap.index) for (let i = 0; i < cap.index.count; i += 3) rIdx.push(rBase + cap.index.array[i], rBase + cap.index.array[i + 2], rBase + cap.index.array[i + 1]);
      else for (let i = 0; i < ra.count; i += 3) rIdx.push(rBase + i, rBase + i + 2, rBase + i + 1);
      geo.dispose(); cap.dispose();

      // Jendela mengikuti sisi bangunan
      const floors = Math.min(5, Math.max(1, Math.floor(h / 3.6)));
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i], q = ring[(i + 1) % ring.length];
        const x0 = p[0] + ox, z0 = p[1] + oz, x1 = q[0] + ox, z1 = q[1] + oz;
        const len = Math.hypot(x1 - x0, z1 - z0);
        const cols = Math.floor(len / 3.4);
        if (cols < 1 || cols * floors > 20) continue;
        const dx = (x1 - x0) / len, dz = (z1 - z0) / len;
        const nx = -dz, nz = dx;
        const yaw = Math.atan2(nx, nz);
        for (let f = 0; f < floors; f++) for (let c = 0; c < cols; c++) {
          const t = (c + .5) / cols;
          const wx = x0 + (x1 - x0) * t + nx * .05;
          const wz = z0 + (z1 - z0) * t + nz * .05;
          const wy = b.ground_m + 1.8 + f * (h - 2.4) / Math.max(1, floors);
          winInstances.push([wx, wy, wz, yaw]);
          frameInstances.push([wx - nx * .01, wy, wz - nz * .01, yaw]);
        }
      }
    }
    if (wPos.length) {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(wPos), 3));
      g.setAttribute('uv', new BufferAttribute(new Float32Array(wUv), 2));
      g.setAttribute('color', new BufferAttribute(new Float32Array(wCol), 3));
      g.setIndex(wIdx); g.computeVertexNormals();
      const wallMat = mat({ vertexColors: true, map: stuccoTex, roughness: .88, side: DoubleSide });
      addMesh(g, wallMat, false);
    }
    if (rPos.length) {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(rPos), 3));
      g.setAttribute('color', new BufferAttribute(new Float32Array(rCol), 3));
      g.setIndex(rIdx); g.computeVertexNormals();
      const roofMat = mat({ vertexColors: true, roughness: .92, side: DoubleSide });
      addMesh(g, roofMat, false);
    }
    if (winInstances.length) {
      const d = new Object3D();
      const wins = new InstancedMesh(winGeo, winMat, winInstances.length);
      winInstances.forEach((p, i) => { d.position.set(p[0], p[1], p[2]); d.rotation.set(0, p[3], 0); d.updateMatrix(); wins.setMatrixAt(i, d.matrix); });
      const frames = new InstancedMesh(frameGeo, frameMat, frameInstances.length);
      frameInstances.forEach((p, i) => { d.position.set(p[0], p[1], p[2]); d.rotation.set(0, p[3], 0); d.updateMatrix(); frames.setMatrixAt(i, d.matrix); });
      scene.add(frames, wins);
    }
  };

  // --- Jalan + trotoar + bata Lombard + rel trem Powell ---
  const buildRoads = () => {
    const center = centerPts(0, 580, 3);
    const lombard = centerPts(0, 222, 3);
    addMesh(ribbon(center, 4.65, .10, .35), M.asphalt);
    addMesh(ribbon(lombard, 4.35, .14, .65), M.brick);
    // trotoar hanya di luar jalur, tidak menutupi permukaan jalan
    for (const side of [-1, 1]) addMesh(ribbon(centerPts(0, 580, 3, side * 5.15), .55, .04, .35), M.concrete);
    for (let s = 330; s < 550; s += 16) {
      const p = sample(s), q = sample(s + 7);
      addMesh(ribbon([[p.x, p.z, p.y + .10], [q.x, q.z, q.y + .10]], .09, 0, 1), M.yellow);
    }
    for (const lat of [-.72, .72]) addMesh(ribbon(centerPts(330, 545, 6, lat), .07, .13, 1), M.metal);
    for (let k = -3; k <= 3; k++) {
      const p = sample(492), p2 = sample(495), lat = k * 1.15;
      addMesh(ribbon([[p.x + p.lx * lat, p.z + p.lz * lat, p.y + .11],
        [p2.x + p2.lx * lat, p2.z + p2.lz * lat, p2.y + .11]], .34, 0, 1), M.white);
    }
    const addStreet = (pts, w) => {
      addMesh(ribbon(pts, w + 1.6, .02, .25), M.concrete);
      addMesh(ribbon(pts, w, .05, .12), M.asphalt);
    };
    for (const z of ['lombard', 'powell']) {
      const ox = z === 'powell' ? 760 : 0, oz = z === 'powell' ? -520 : 0;
      for (const st of corridor.zones[z].streets) {
        addStreet(st.pts.map(p => [p[0] + ox, p[1] + oz, p[2]]), 4.6);
      }
    }
    // Gedung atap awal (Hyde St roof)
    {
      const p = sample(10), q = sample(16);
      const cx = (p.x + q.x) / 2, cz = (p.z + q.z) / 2;
      box(24, 9, 15, M.brick, new Vector3(cx - p.tx * 3, p.y - 4.2, cz - p.tz * 3), Math.atan2(-p.tz, p.tx));
      box(24.4, .35, 15.4, M.concrete, new Vector3(cx - p.tx * 3, p.y + .05, cz - p.tz * 3), Math.atan2(-p.tz, p.tx));
    }
  };

  // --- Dekorasi: pohon daun berlapis, bed hidrangea, tiang lampu, rambu, wallride ---
  const buildDecor = () => {
    const dummy = new Object3D();
    const leafGeo = new PlaneGeometry(1, 1);
    const trunkGeo = new CylinderGeometry(.08, .18, 3.6, 8); trunkGeo.translate(0, 1.8, 0);
    const branchGeo = new CylinderGeometry(.04, .09, 1.4, 6); branchGeo.translate(0, .7, 0);
    const cols = [0xffffff, 0xdbedd0, 0xcce2bc, 0xf3f8e5].map(c => new Color(c));
    const bloom = [0xf2a6c8, 0xc3b0ef, 0x9fb8f2, 0xffffff, 0xe6d8f8].map(c => new Color(c));

    const treePts = [];
    for (let s = 22; s < 220; s += 5.5) for (const side of [-1, 1]) {
      if (rnd() < .35) continue;
      const p = sample(s), lat = side * (10.5 + rnd() * 1.2);
      treePts.push([p.x + p.lx * lat, p.y, p.z + p.lz * lat]);
    }
    for (let s = 330; s < 540; s += 9) {
      const p = sample(s), lat = (rnd() < .5 ? -1 : 1) * (8.2 + rnd() * 1.3);
      treePts.push([p.x + p.lx * lat, p.y, p.z + p.lz * lat]);
    }
    const trunks = new InstancedMesh(trunkGeo, M.bark, treePts.length);

    const branches = new InstancedMesh(branchGeo, M.bark, treePts.length * 3);
    const leaves = new InstancedMesh(leafGeo, M.leaf, treePts.length * 34);
    treePts.forEach((p, i) => {
      const sc = .85 + rnd() * .5, rot = rnd() * 6.28;
      dummy.rotation.set((rnd() - .5) * .08, rot, (rnd() - .5) * .08);
      dummy.scale.setScalar(sc);
      dummy.position.set(p[0], p[1] - .1, p[2]); dummy.updateMatrix(); trunks.setMatrixAt(i, dummy.matrix);
      for (let b = 0; b < 3; b++) {
        const a = rot + b * 2.09;
        dummy.position.set(p[0] + Math.cos(a) * .15, p[1] + 2.1 * sc, p[2] + Math.sin(a) * .15);
        dummy.rotation.set(Math.sin(a) * .65, a, -Math.cos(a) * .65);
        dummy.updateMatrix(); branches.setMatrixAt(i * 3 + b, dummy.matrix);
      }
      for (let l = 0; l < 34; l++) {
        const a = rot + rnd() * 6.28, r = (.2 + rnd() * 1.5) * sc;
        dummy.position.set(p[0] + Math.cos(a) * r, p[1] + (2.5 + rnd() * 2.3) * sc, p[2] + Math.sin(a) * r);
        dummy.rotation.set((rnd() - .5) * 1.5, rnd() * 6.28, (rnd() - .5) * 1.5);
        dummy.scale.setScalar((.9 + rnd() * .9) * sc);
        dummy.updateMatrix(); leaves.setMatrixAt(i * 34 + l, dummy.matrix);
        leaves.setColorAt(i * 34 + l, cols[(rnd() * cols.length) | 0]);
      }
    });
    trunks.castShadow = true; leaves.castShadow = true;
    scene.add(trunks, branches, leaves);

    // Bed hidrangea khas Lombard
    const bedPts = [];
    for (let s = 28; s < 218; s += 11) {
      const p = sample(s), lat = ((s / 11 | 0) % 2 ? 1 : -1) * 6.7;
      bedPts.push([p.x + p.lx * lat, p.y, p.z + p.lz * lat, Math.atan2(-p.tz, p.tx)]);
    }
    const bush = new InstancedMesh(leafGeo, M.leaf, bedPts.length * 14);
    const flowers = new InstancedMesh(leafGeo, M.flower, bedPts.length * 22);
    const curbGeo = new BoxGeometry(3.4, .18, 1.1);
    const curbs = new InstancedMesh(curbGeo, M.brick, bedPts.length);
    bedPts.forEach((p, i) => {
      dummy.position.set(p[0], p[1] + .09, p[2]); dummy.rotation.set(0, p[3], 0); dummy.scale.setScalar(1);
      dummy.updateMatrix(); curbs.setMatrixAt(i, dummy.matrix);
      for (let l = 0; l < 14; l++) {
        const a = rnd() * 6.28, r = rnd() * 1.3;
        dummy.position.set(p[0] + Math.cos(a) * r, p[1] + .28 + rnd() * .25, p[2] + Math.sin(a) * r);
        dummy.rotation.set((rnd() - .5) * 1.2, rnd() * 6.28, (rnd() - .5) * 1.2);
        dummy.scale.setScalar(.9 + rnd() * .65);
        dummy.updateMatrix(); bush.setMatrixAt(i * 14 + l, dummy.matrix);
        bush.setColorAt(i * 14 + l, cols[(rnd() * cols.length) | 0]);
      }
      for (let f = 0; f < 22; f++) {
        const a = rnd() * 6.28, r = rnd() * 1.25;
        dummy.position.set(p[0] + Math.cos(a) * r, p[1] + .48 + rnd() * .28, p[2] + Math.sin(a) * r);
        dummy.rotation.set((rnd() - .5) * .9, rnd() * 6.28, (rnd() - .5) * .9);
        dummy.scale.setScalar(.55 + rnd() * .4);
        dummy.updateMatrix(); flowers.setMatrixAt(i * 22 + f, dummy.matrix);
        flowers.setColorAt(i * 22 + f, bloom[(rnd() * bloom.length) | 0]);
      }
    });
    curbs.receiveShadow = true; bush.castShadow = true;
    scene.add(curbs, bush, flowers);

    // Tiang lampu jalan: tiang kotak + lengan + kepala + lensa
    const lampPts = [];
    for (let s = 34; s < 550; s += 28) {
      if (s > 312 && s < 340) continue;
      const p = sample(s), side = ((s / 28 | 0) % 2 ? 1 : -1), lat = side * 7.2;
      lampPts.push([p.x + p.lx * lat, p.y, p.z + p.lz * lat, side]);
    }
    const pole = new InstancedMesh(new BoxGeometry(.11, 5.8, .11), M.metal, lampPts.length);
    const arm = new InstancedMesh(new BoxGeometry(.95, .08, .08), M.metal, lampPts.length);
    const head = new InstancedMesh(new BoxGeometry(.5, .14, .32), M.metal, lampPts.length);
    const lens = new InstancedMesh(new BoxGeometry(.42, .05, .24),
      mat({ color: 0xffe6b0, emissive: 0xffc766, emissiveIntensity: .6, roughness: .3 }), lampPts.length);
    lampPts.forEach((p, i) => {
      dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(1);
      dummy.position.set(p[0], p[1] + 2.9, p[2]); dummy.updateMatrix(); pole.setMatrixAt(i, dummy.matrix);
      const dir = -p[3];
      dummy.position.set(p[0] + dir * .45, p[1] + 5.76, p[2]); dummy.updateMatrix(); arm.setMatrixAt(i, dummy.matrix);
      dummy.position.set(p[0] + dir * .9, p[1] + 5.68, p[2]); dummy.updateMatrix(); head.setMatrixAt(i, dummy.matrix);
      dummy.position.set(p[0] + dir * .9, p[1] + 5.59, p[2]); dummy.updateMatrix(); lens.setMatrixAt(i, dummy.matrix);
    });
    pole.castShadow = true; scene.add(pole, arm, head, lens);

    // Rambu jalan
    const signTex = tex(256, 80, (g, w, h) => {
      g.fillStyle = '#126b3a'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#fff'; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8);
      g.fillStyle = '#fff'; g.font = '900 34px system-ui'; g.textAlign = 'center';
      g.fillText('LOMBARD ST', w / 2, 54);
    });
    const signMat = mat({ map: signTex, side: DoubleSide });
    for (const s of [62, 192, 424, 492]) {
      const p = sample(s), lat = s === 424 ? -4.4 : 5.0;
      const v = p.x + p.lx * lat, z = p.z + p.lz * lat;
      const post = new Mesh(new CylinderGeometry(.045, .045, 2.8, 8), M.metal);
      post.position.set(v, p.y + 1.4, z); post.castShadow = true; scene.add(post);
      const sign = new Mesh(new BoxGeometry(.9, .28, .05), signMat);
      sign.position.set(v, p.y + 2.65, z);
      sign.rotation.y = Math.atan2(-p.tx, -p.tz);
      scene.add(sign);
    }

    // Dinding wallride bata + iklan cat "Twin G Ginger Ale"
    {
      const p = sample(424.6), yaw = Math.atan2(-p.tz, p.tx);
      const ad = tex(512, 256, (g, w, h) => {
        g.fillStyle = '#2e5b48'; g.fillRect(0, 0, w, h);
        g.strokeStyle = '#e8d6a0'; g.lineWidth = 10; g.strokeRect(14, 14, w - 28, h - 28);
        g.fillStyle = '#f2d27a'; g.font = '900 78px Georgia'; g.textAlign = 'center';
        g.fillText('TWIN G', w / 2, 108);
        g.fillStyle = '#e9dfc0'; g.font = '900 60px Georgia';
        g.fillText('GINGER ALE', w / 2, 185);
        for (let i = 0; i < 300; i++) { g.fillStyle = 'rgba(20,20,18,.18)'; g.fillRect(rnd() * w, rnd() * h, 3 + rnd() * 18, 1); }
      });
      box(26, 5.2, .7, M.brick, at(424.6, -4.35, 2.2), yaw, true);
      const panel = new Mesh(new PlaneGeometry(10, 3.2), mat({ map: ad, roughness: .9 }));
      panel.position.copy(at(424.6, -3.97, 2.3)); panel.rotation.y = yaw;
      scene.add(panel);
    }

    // Ramp & mobil di Powell
    for (const s of [190, 220, 360, 390, 462, 478]) {
      const p = sample(s), lat = ((s / 30 | 0) % 2 ? 1 : -1) * 5.2;
      box(4.2, 1.35, 1.8, mat({ color: [0xe9e7e2, 0x313c47, 0x9c322e, 0xc8c4bb, 0x3f6a83][(rnd() * 5) | 0], roughness: .4, metalness: .2 }), at(s, lat, .75), Math.atan2(-p.tz, p.tx));
      box(2.1, .8, 1.65, mat({ color: 0x26343d, roughness: .2, metalness: .4 }), at(s, lat, 1.75), Math.atan2(-p.tz, p.tx));
    }
    {
      const p = sample(490);
      const ramp = box(7, .28, 2.6, M.concrete, at(490, 0, .75), Math.atan2(-p.tz, p.tx));
      ramp.rotateZ(-.18);
    }
    for (const s of [458, 470, 505]) {
      const p = sample(s);
      box(4.8, .35, 1.9, mat({ color: 0xc0392b, roughness: .8 }), at(s, -5.6, 2.9), Math.atan2(-p.tz, p.tx));
    }
    // Label nama jalan menghadap jalur
    const labels = [['LOMBARD ST', 60], ['POWELL ST', 348], ['POWELL x BUSH', 500]];
    for (const [name, s0] of labels) {
      const p = sample(s0);
      const t = tex(512, 96, (g, w, h) => {
        g.fillStyle = '#14603a'; g.fillRect(0, 0, w, h);
        g.strokeStyle = '#f6f3ea'; g.lineWidth = 6; g.strokeRect(5, 5, w - 10, h - 10);
        g.fillStyle = '#f6f3ea'; g.font = '900 54px system-ui'; g.textAlign = 'center';
        g.fillText(name, w / 2, 66);
      });
      for (const lat of [-5.4, 5.4]) {
        const sign = new Mesh(new PlaneGeometry(3.2, .6), mat({ map: t, side: DoubleSide, roughness: .8 }));
        sign.position.copy(at(s0, lat, 3.1));
        sign.rotation.y = Math.atan2(-p.tx, -p.tz);
        scene.add(sign);
      }
    }
    // Garis finish
    {
      const p = sample(556), yaw = Math.atan2(-p.tz, p.tx);
      for (const lat of [-5.4, 5.4]) box(.14, 6.4, .14, M.metal, at(556, lat, 3.2), 0);
      const banner = tex(512, 80, (g, w, h) => {
        g.fillStyle = '#d43a2a'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#fff'; g.font = '900 52px system-ui'; g.textAlign = 'center';
        g.fillText('FINISH', w / 2, 58);
      });
      banner.wrapS = banner.wrapT = 1001;
      const sign = new Mesh(new PlaneGeometry(10.8, 1.7), mat({ map: banner, side: DoubleSide, roughness: .8 }));
      sign.position.copy(at(556, 0, 5.5)); sign.rotation.y = Math.atan2(-p.tx, -p.tz);
      scene.add(sign);
    }
  };

  // --- Skater humanoid: kaos putih, celana gelap, helm oranye + papan ---
  // Panel ellipsoid ber-tulang mengikuti pose (bukan bola-bola terpisah).
  let skater, board, bones = {};
  const buildSkater = () => {
    skater = new Group();
    const P = (name, parent, x, y, z) => {
      const b = new Object3D(); b.name = name; bones[name] = b;
      b.position.set(x, y, z); (parent ? bones[parent] : skater).add(b);
    };
    P('Hips', null, 0, 1.02, 0);
    P('Spine', 'Hips', 0, .18, 0);
    P('Chest', 'Spine', 0, .24, 0);
    P('Neck', 'Chest', 0, .20, 0);
    P('Head', 'Neck', 0, .12, 0);
    for (const [s, k] of [['L', 1], ['R', -1]]) {
      P(s + 'Shoulder', 'Chest', k * .21, .13, 0);
      P(s + 'Elbow', s + 'Shoulder', k * .06, -.29, 0);
      P(s + 'Hand', s + 'Elbow', k * .02, -.27, 0);
      P(s + 'Hip', 'Hips', k * .12, -.04, 0);
      P(s + 'Knee', s + 'Hip', k * .01, -.42, k * .10);
      P(s + 'Foot', s + 'Knee', 0, -.42, -k * .07);
    }
    const skin = mat({ color: 0xe8b48c, roughness: .72 });
    const tee = mat({ color: 0xf3f1ea, roughness: .85 });
    const pants = mat({ color: 0x2d3a46, roughness: .9 });
    const shoe = mat({ color: 0xf5f3ec, roughness: .8 });
    const helmet = mat({ color: 0xf07028, roughness: .38, metalness: .08 });
    const sphere = new SphereGeometry(1, 14, 10);
    // Panel tubuh memanjang (torso kaos, lengan, kaki celana) menyambung antar sendi
    const panel = (a, b, w, d, m) => {
      const B = bones[b].position, len = B.length();
      const o = new Mesh(sphere, m);
      o.scale.set(w, len * .58, d);
      o.position.copy(B).multiplyScalar(.5);
      o.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), B.clone().normalize());
      o.castShadow = true; bones[a].add(o); return o;
    };
    const joint = (bone, w, h, d, m, x = 0, y = 0, z = 0) => {
      const o = new Mesh(sphere, m); o.scale.set(w, h, d); o.position.set(x, y, z);
      o.castShadow = true; bones[bone].add(o); return o;
    };
    joint('Hips', .165, .105, .115, pants);
    panel('Hips', 'Spine', .155, .105, tee);
    panel('Spine', 'Chest', .19, .115, tee);
    joint('Chest', .195, .14, .115, tee, 0, .07, 0);
    joint('Neck', .055, .06, .055, skin);
    joint('Head', .092, .112, .10, skin, 0, .06, 0);
    const cap = new Mesh(new SphereGeometry(.112, 18, 12, 0, Math.PI * 2, 0, Math.PI * .62), helmet);
    cap.position.set(0, .075, 0); cap.castShadow = true; bones.Head.add(cap);
    const visor = new Mesh(new BoxGeometry(.15, .025, .08), mat({ color: 0x222a32, roughness: .3 }));
    visor.position.set(0, .072, .09); bones.Head.add(visor);
    for (const [s, k] of [['L', 1], ['R', -1]]) {
      joint(s + 'Shoulder', .065, .065, .065, tee);
      panel(s + 'Shoulder', s + 'Elbow', .052, .052, skin);
      joint(s + 'Elbow', .048, .048, .048, skin);
      panel(s + 'Elbow', s + 'Hand', .048, .048, skin);
      joint(s + 'Hand', .042, .045, .042, skin);
      panel(s + 'Hip', s + 'Knee', .072, .072, pants);
      joint(s + 'Knee', .06, .06, .06, pants);
      panel(s + 'Knee', s + 'Foot', .06, .06, pants);
      joint(s + 'Foot', .062, .048, .13, shoe, 0, -.04, .045);
    }
    scene.add(skater);

    // Papan skateboard
    board = new Group();
    const deck = new Mesh(new BoxGeometry(.54, .045, 1.12), M.wood);
    deck.castShadow = true; board.add(deck);
    const grip = new Mesh(new BoxGeometry(.50, .008, 1.04), M.grip); grip.position.y = .026; board.add(grip);
    const truckMat = mat({ color: 0x9aa2aa, metalness: .8, roughness: .35 });
    const wheelGeo = new CylinderGeometry(.033, .033, .028, 14);
    for (const z of [-.32, .32]) {
      const tr = new Mesh(new BoxGeometry(.18, .035, .08), truckMat); tr.position.set(0, -.04, z); board.add(tr);
      for (const x of [-.095, .095]) {
        const wh = new Mesh(wheelGeo, M.wheel);
        wh.rotation.x = Math.PI / 2; wh.position.set(x, -.068, z); board.add(wh);
      }
    }
    scene.add(board);
  };

  // Pose skater mengikuti kecepatan, trik, dan kemiringan badan (Stride-style stride clock)
  const poseSkater = (st, dt) => {
    const p = sample(st.s);
    const speed = clamp((st.v || 0) / 16, 0, 1.3);
    const t = st.time ?? 0;
    const tr = st.activeTrick;
    const u = tr ? clamp(st.trickT / st.trickDur, 0, 1) : 0;
    const stride = Math.sin(t * (5 + speed * 6));
    const crouch = st.tuck ? .22 : (tr ? .1 : 0);
    const lean = st.activeTrick?.clip === 'manual' ? -.25 : .14 + speed * .20;

    bones.Hips.position.y = 1.02 - crouch + Math.abs(stride) * .025 * speed;
    bones.Spine.rotation.x = lean;
    bones.Chest.rotation.x = lean * .4;
    bones.Chest.rotation.y = st.activeTrick?.clip === 'boardslide' ? Math.sin(u * Math.PI) * .55 : -stride * .12 * speed;
    bones.Neck.rotation.x = -lean * .5;

    // Kaki kiri kanan bergantian di papan, angkat saat lompat/ollie
    const air = st.airY > .15 || (tr && ['leap','ollie','kickflip','melon','indy','spin540'].includes(tr.clip));
    for (const [s, k] of [['L', 1], ['R', -1]]) {
      const ph = stride * k;
      bones[s + 'Hip'].rotation.x = air ? -.55 - k * .12 : -.30 + ph * .04 * speed;
      bones[s + 'Hip'].rotation.z = k * .04;
      bones[s + 'Knee'].rotation.x = air ? 1.0 : .42 + crouch * 1.2 + Math.max(0, -ph) * .08;
      bones[s + 'Foot'].rotation.x = air ? -.38 : -.12;
      bones[s + 'Shoulder'].rotation.x = air ? -0.9 : .5 + stride * k * .25 * speed;
      bones[s + 'Shoulder'].rotation.z = k * (air ? .55 : .24);
      bones[s + 'Elbow'].rotation.x = -.45 - (air ? .3 : 0);
    }
    // Papan menempel di bawah kaki, miring mengikuti rel/udara
    const r = at(st.s, st.lat, st.airY);
    board.position.copy(r).y += .04;
    board.rotation.set(0, Math.atan2(-p.tz, p.tx) + .36, 0);
    board.rotateX(clamp(-st.latVel * .045, -.22, .22));
    if (tr) {
      if (tr.clip === 'kickflip') board.rotateX(clamp((u - .25) / .5, 0, 1) * Math.PI * 2);
      else if (tr.clip === 'ollie' || tr.clip === 'leap') board.rotateX(Math.sin(u * Math.PI) * -.35);
      else if (tr.clip === 'manual') board.rotateX(-.28);
      else if (tr.clip === 'boardslide') board.rotateY(Math.sin(u * Math.PI) * .45);
    }
  };

  const updateSkater = (st, dt) => {
    const p = sample(st.s);
    const yaw = Math.atan2(-p.tz, p.tx);
    const r = at(st.s, st.lat, st.airY);
    skater.position.copy(r);
    skater.rotation.set(0, yaw + .36, 0);
    if (st.activeTrick) {
      const u = clamp(st.trickT / st.trickDur, 0, 1), clip = st.activeTrick.clip;
      if (clip === 'spin540') skater.rotateY(-smoothStep(u) * Math.PI * 3);
      else if (clip === 'wallride') skater.rotateX(Math.sin(u * Math.PI) * .9);
      else if (clip === 'boardslide') skater.rotateY(Math.sin(u * Math.PI) * .5);
      skater.rotateX(clamp(-st.latVel * .04, -.15, .15));
    } else skater.rotateX(clamp(-st.latVel * .04, -.15, .15));
    poseSkater(st, dt);

    const desired = new Vector3(
      p.x - p.tx * 5.6 + p.lx * st.lat * .35,
      p.y + st.airY * .35 + 2.6,
      p.z - p.tz * 5.6 + p.lz * st.lat * .35
    );
    const k = 1 - Math.exp(-dt * 4.6);
    camera.position.lerp(desired, k);
    camera.up.set(0, 1, 0);
    camera.lookAt(new Vector3(p.x + p.tx * 4.6, p.y + .92, p.z + p.tz * 4.6));
    camera.rotateZ(clamp(st.latVel * .012, -.045, .045));
    sun.position.set(r.x - 70, r.y + 95, r.z + 45);
    sun.target.position.copy(r); sun.target.updateMatrixWorld();
    fill.position.set(r.x + 40, r.y + 35, r.z - 40);
    fill.target.position.copy(r); fill.target.updateMatrixWorld();
  };
  function smoothStep(t) { return t * t * (3 - 2 * t); }

  window.__visual = {
    async init(c, r) {
      corridor = c; route = r;
      terrainMesh('lombard'); terrainMesh('powell');
      buildCity('lombard'); buildCity('powell');
      buildRoads(); buildDecor();
      buildSkater();

    },
    update: updateSkater,
    camera, scene, renderer,
    setCamera(s) {
      const p = sample(s);
      camera.position.set(p.x - p.tx * 5.6, p.y + 2.6, p.z - p.tz * 5.6);
      camera.lookAt(p.x + p.tx * 5, p.y + .95, p.z + p.tz * 5);
      sun.position.set(p.x - 70, p.y + 95, p.z + 45);
      sun.target.position.set(p.x, p.y, p.z); sun.target.updateMatrixWorld();
    },
    render() { renderer.render(scene, camera); },
    stats() {
      return { drawCalls: renderer.info.render.calls, tris: renderer.info.render.triangles, pixelRatio: renderer.getPixelRatio() };
    }
  };
})();
