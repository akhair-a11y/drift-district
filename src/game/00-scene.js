    const mount = mountRef.current;
    if (!mount) return;

    /* ---------------- deterministic PRNG ---------------- */
    let seed = 987654321;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const rr = (a, b) => a + rnd() * (b - a);

    /* ---------------- renderer / scene ---------------- */
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    mount.appendChild(renderer.domElement);
    const gfxFlags = { hdr: false };   // set by the graphics pipeline (ULTRA renders true HDR)
    // online state (the networking itself is further down; see ONLINE)
    const net = { ws: null, state: "off", id: null, host: null, room: "", name: "", err: "", peers: new Map(), sendT: 0, worldT: 0, ignore: new Map() };
    let netClockOff = 0, guestFast = false;   // guests follow the host's clock and fast-forward
    const hostFastReq = new Map();
    const online = () => net.state === "on";
    const isGuest = () => online() && net.host !== net.id;
    const fastNow = () => (isGuest() ? guestFast : timeFast || [...hostFastReq.values()].some(Boolean));
    const remoteTargets = [];   // friends' police officers you can fight (proxies, rebuilt every frame)
    const remoteVehs = [];      // friends' cars + police cars (bullets stop on them)
    const netShots = [];        // tracers fired here since the last update, for friends to draw
    let netCopId = 0;

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x8a5f78, 130, 540);

    const camera = new THREE.PerspectiveCamera(
      64, mount.clientWidth / mount.clientHeight, 0.1, 1800
    );

    /* ---------------- sky dome (time-of-day gradient, sun, moon, stars) ---------------- */
    const SUN_DIR = new THREE.Vector3(-0.62, 0.30, -0.72).normalize(); // live, driven by the clock
    const skyGeo = new THREE.SphereGeometry(700, 32, 18);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        zenith: { value: new THREE.Color(0x1c2450) },
        horizon: { value: new THREE.Color(0xff9a5c) },
        below: { value: new THREE.Color(0x2a1e33) },
        sunDir: { value: SUN_DIR.clone() },
        sunCol: { value: new THREE.Color(0xffd9a8) },
        moonDir: { value: new THREE.Vector3(0.6, 0.4, 0.7).normalize() },
        sunVis: { value: 1 }, moonVis: { value: 0 }, starAmt: { value: 0 },
        linOut: { value: 0 },   // 1 = write linear light (HDR pipeline), 0 = display colour
      },
      vertexShader: `
        varying vec3 vDir;
        void main(){
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
        }`,
      fragmentShader: `
        varying vec3 vDir;
        uniform vec3 zenith, horizon, below, sunDir, sunCol, moonDir;
        uniform float sunVis, moonVis, starAmt, linOut;
        float hash(vec3 p){
          p = fract(p * 0.3183099 + 0.1); p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }
        void main(){
          vec3 d = normalize(vDir);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 sky = mix(horizon, zenith, pow(h, 0.5));
          if (d.y < 0.0) sky = mix(horizon, below, clamp(-d.y * 4.0, 0.0, 1.0));
          float s = max(dot(d, sunDir), 0.0);
          sky += sunCol * (pow(s, 20.0) * 0.5 + pow(s, 900.0) * 2.2) * sunVis;   // glow + disc
          float m = max(dot(d, moonDir), 0.0);
          sky += vec3(0.85, 0.9, 1.0) * (pow(m, 2600.0) * 1.8 + pow(m, 60.0) * 0.07) * moonVis;
          float st = hash(floor(d * 380.0));
          float star = step(0.9972, st) * smoothstep(0.02, 0.3, d.y) * (0.45 + 0.55 * fract(st * 937.0));
          sky += vec3(star) * starAmt;
          if (linOut > 0.5) {   // display colour -> linear light; whatever was past white stays as HDR headroom for bloom
            vec3 c = min(sky, vec3(1.0));
            sky = mix(pow((c + 0.055) / 1.055, vec3(2.4)), c / 12.92, step(c, vec3(0.04045))) + max(sky - 1.0, 0.0) * 1.6;
          }
          gl_FragColor = vec4(sky, 1.0);
        }`,
    });
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    scene.add(skyDome);
    // a second dome in its own scene feeds the reflection env-map; re-baked as the sky changes
    const skyScene = new THREE.Scene();
    skyScene.add(new THREE.Mesh(skyGeo, skyMat));
    const pmrem = new THREE.PMREMGenerator(renderer);
    let envRT = pmrem.fromScene(skyScene);
    scene.environment = envRT.texture;
    function rebakeEnv() {
      const old = envRT;
      const lo = skyMat.uniforms.linOut.value;
      skyMat.uniforms.linOut.value = 0;   // ambient lighting keeps its classic calibration
      envRT = pmrem.fromScene(skyScene);
      skyMat.uniforms.linOut.value = lo;
      scene.environment = envRT.texture;
      old.dispose();
    }

    /* ---------------- lights ---------------- */
    const hemi = new THREE.HemisphereLight(0x6f7cc9, 0x46323f, 0.55);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffb37a, 1.25);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 20;
    sun.shadow.camera.far = 420;
    sun.shadow.camera.left = -80;
    sun.shadow.camera.right = 80;
    sun.shadow.camera.top = 80;
    sun.shadow.camera.bottom = -80;
    sun.shadow.bias = -0.00035;
    sun.shadow.normalBias = 0.05;   // no acne stripes on flat ground at low sun
    scene.add(sun);
    scene.add(sun.target);

