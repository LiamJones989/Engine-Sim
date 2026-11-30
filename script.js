/* ============================================================
   APEX ENGINE LAB — FIXED SCRIPT
   Three.js r128 — drop-in replacement for script.js
   ============================================================ */

(() => {
  "use strict";

  // ------------------------------------------------------------
  // DOM
  // ------------------------------------------------------------
  const $ = (id) => document.getElementById(id);

  const view = $("view");
  const tip = $("tip");
  const partsPanel = $("parts");
  const detailPanel = $("detail");

  const startButton = $("start");
  const startText = $("startText");
  const throttleInput = $("throttle");
  const throttleOutput = $("tOut");
  const slowInput = $("slow");
  const autoInput = $("auto");

  const engineModeButton = $("mEngine");
  const driveModeButton = $("mDrive");
  const resetCameraButton = $("resetCamera");
  const camFrontButton = $("camFront");
  const camSideButton = $("camSide");
  const camTopButton = $("camTop");
  const toggleBodyButton = $("toggleBody");

  const gearsElement = $("gears");
  const gearText = $("gt");
  const gearDisplay = $("gearDisplay");
  const clutchState = $("clutchState");

  const rpmElement = $("rpm");
  const speedElement = $("kph");
  const tempElement = $("temp");
  const tempStateElement = $("tempState");
  const oilElement = $("oil");
  const powerBar = $("bar");
  const engineStatus = $("engineStatus");

  const chipsElement = $("chips");
  const strokesElement = $("strokes");

  const viewTitle = $("viewTitle");
  const viewSubtitle = $("viewSubtitle");
  const stageMode = $("stageMode");

  // The loading screen is bypassed. Errors (if any) show as a small message on the stage.
  function showFailure(message) {
    console.error("Engine Simulator:", message);
    const stage = view && view.parentElement;
    if (!stage) return;
    let box = document.getElementById("engineError");
    if (!box) {
      box = document.createElement("div");
      box.id = "engineError";
      box.style.cssText = "position:absolute;inset:0;z-index:6;display:flex;flex-direction:column;" +
        "justify-content:center;align-items:center;gap:8px;background:#0b1420;color:#fff;" +
        "font:800 11px Inter,sans-serif;letter-spacing:1.3px;text-align:center;padding:20px";
      stage.appendChild(box);
    }
    box.innerHTML = "<strong>3D ENGINE FAILED TO START</strong><small style='color:#8292a5;letter-spacing:0'></small>";
    box.querySelector("small").textContent = message;
  }

  function hideLoading() {}

  if (!view) { showFailure("Canvas #view was not found."); return; }
  if (!window.THREE) { showFailure("Three.js did not load. Check your internet connection or the CDN link."); return; }

  // ------------------------------------------------------------
  // DATA
  // ------------------------------------------------------------
  const PARTS = {
    block: ["Cylinder Block", "The main body of the engine. It contains four cylinders where the pistons move up and down."],
    head: ["Cylinder Head", "The top section of the engine. It contains the valves, spark plugs, and combustion chambers."],
    chamber: ["Combustion Chamber", "The space above each piston. Air and fuel are compressed here before ignition."],
    piston: ["Piston", "Moves up and down inside the cylinder. Combustion pushes it downward, creating mechanical power."],
    rod: ["Connecting Rod", "Connects the piston to the crankshaft and transfers the piston's movement."],
    crank: ["Crankshaft", "Converts the pistons' up-and-down movement into rotational movement."],
    valve: ["Intake and Exhaust Valves", "Intake valves (blue) allow air and fuel into the cylinder. Exhaust valves (orange) let burned gases escape."],
    cam: ["Camshaft", "Controls when the intake and exhaust valves open and close. It turns at half crankshaft speed."],
    spark: ["Spark Plug", "Creates an electrical spark that ignites the compressed air-fuel mixture."],
    flywheel: ["Flywheel", "Stores rotational energy and helps keep the crankshaft spinning smoothly."],
    clutch: ["Clutch", "Connects and disconnects engine power from the transmission."],
    transmission: ["Transmission", "Uses different gear ratios to control the relationship between engine RPM and wheel speed."],
    intake: ["Intake Manifold", "Distributes incoming air to the four cylinders."],
    exhaust: ["Exhaust Manifold", "Collects exhaust gases from the cylinders and directs them away from the engine."],
    radiator: ["Radiator", "Transfers heat from the engine coolant into the surrounding air."],
    wheel: ["Drive Wheels", "Receive rotational power through the transmission and drivetrain."]
  };

  const GEAR_TEXT = [
    "Neutral — engine is disconnected from the wheels.",
    "1st gear — maximum torque multiplication for pulling away.",
    "2nd gear — strong acceleration through low speeds.",
    "3rd gear — balanced pull for city and back-road driving.",
    "4th gear — efficient cruising with good response.",
    "5th gear — overdrive: lowest engine speed at highway pace."
  ];

  const STROKES = ["INTAKE", "COMPRESSION", "POWER", "EXHAUST"];
  const GEAR_RATIOS = [0, 3.6, 2.1, 1.4, 1.05, 0.85];

  const CYLINDERS = 4;
  // Cycle offsets (degrees) so the cylinders fire in order 1 - 3 - 4 - 2.
  const FIRING_OFFSETS_DEG = [0, 540, 180, 360];

  const IDLE_RPM = 850;
  const MAX_RPM = 7000;
  const KMH_PER_RPM = 0.0278;      // km/h per rpm at ratio 1.0 (includes final drive)
  const VISUAL_RPM_SCALE = 0.07;   // real rpm is far too fast to watch, so slow the visuals

  // Crank geometry (shared by the model and the animation).
  const CRANK_Y = -1.0;
  const CRANK_R = 0.25;
  const ROD_L = 1.1;

  const COLORS = {
    metal: 0x8997a7, darkMetal: 0x354354, aluminum: 0xb9c6d2, orange: 0xff7838,
    blue: 0x2589ff, red: 0xff3434, black: 0x151b24, rubber: 0x101319, white: 0xeaf3ff
  };

  // ------------------------------------------------------------
  // STATE
  // ------------------------------------------------------------
  let scene, camera, renderer;
  let engineGroup, carGroup, bodyGroup, platformGroup, grid;
  let animationFrame = null;
  let camGoal = null;
  const engineParts = [];
  const clickableParts = [];

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const clock = new THREE.Clock();
  const camTarget = new THREE.Vector3(0.6, 0.1, 0);

  const state = {
    running: false,
    driveMode: false,
    automatic: false,
    throttle: 0,
    keyThrottle: 0,
    rpm: 0,
    speed: 0,
    distance: 0,
    gear: 0,
    shiftTimer: 0,
    engineAngle: 0,
    camAngle: 0,
    slowMotion: 1,
    selected: null,
    mouseDown: false,
    dragging: false,
    lastX: 0,
    lastY: 0,
    cameraAngle: -0.7,
    cameraElevation: 0.45,
    cameraDistance: 12,
    steering: 0,
    coolant: 22,
    oil: 0,
    bodyHidden: false,
    keys: {}
  };

  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  // ------------------------------------------------------------
  // MATERIALS + MESH HELPERS
  // ------------------------------------------------------------
  function material(color, metalness = 0.3, roughness = 0.45) {
    return new THREE.MeshStandardMaterial({ color, metalness, roughness });
  }

  const mats = {
    aluminum: material(COLORS.aluminum, 0.85, 0.25),
    metal: material(COLORS.metal, 0.8, 0.3),
    dark: material(COLORS.darkMetal, 0.75, 0.35),
    black: material(COLORS.black, 0.25, 0.55),
    orange: material(COLORS.orange, 0.5, 0.3),
    blue: material(COLORS.blue, 0.45, 0.25),
    rubber: material(COLORS.rubber, 0.05, 0.9),
    gold: material(0xd5a52c, 0.8, 0.25),
    red: material(COLORS.red, 0.35, 0.3),
    white: material(COLORS.white, 0.3, 0.35)
  };

  // See-through "cutaway" material so the pistons, rods and crank are visible.
  const shellMat = new THREE.MeshStandardMaterial({
    color: 0x9fb4c8, metalness: 0.3, roughness: 0.4,
    transparent: true, opacity: 0.14, depthWrite: false
  });
  const edgeMat = new THREE.LineBasicMaterial({ color: 0x7da6c8, transparent: true, opacity: 0.55 });

  function addMesh(parent, geometry, mat, position, name) {
    // Named (clickable) parts get their own material so highlighting one
    // part doesn't light up everything that shares a colour.
    const mesh = new THREE.Mesh(geometry, name ? mat.clone() : mat);
    mesh.position.set(position[0], position[1], position[2]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (name) {
      mesh.userData.part = name;
      engineParts.push(mesh);
      clickableParts.push(mesh);
    }
    parent.add(mesh);
    return mesh;
  }

  const box = (p, w, h, d, m, x, y, z, name) =>
    addMesh(p, new THREE.BoxGeometry(w, h, d), m, [x, y, z], name);

  const cylinder = (p, rt, rb, h, m, x, y, z, name, seg = 24) =>
    addMesh(p, new THREE.CylinderGeometry(rt, rb, h, seg), m, [x, y, z], name);

  const sphere = (p, r, m, x, y, z, name) =>
    addMesh(p, new THREE.SphereGeometry(r, 20, 14), m, [x, y, z], name);

  // Torus lying flat (axis = Y) by default.
  function ring(p, radius, tube, m, x, y, z, name) {
    const mesh = addMesh(p, new THREE.TorusGeometry(radius, tube, 8, 48), m, [x, y, z], name);
    mesh.rotation.x = Math.PI / 2;
    return mesh;
  }

  function rod(p, start, end, radius, m, name) {
    const a = new THREE.Vector3(...start);
    const b = new THREE.Vector3(...end);
    const dir = new THREE.Vector3().subVectors(b, a);
    const mesh = addMesh(p, new THREE.CylinderGeometry(radius, radius, dir.length(), 12), m,
      [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2], name);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    return mesh;
  }

  // Transparent housing with outlined edges.
  function shell(parent, geometry, x, y, z, name) {
    const mesh = addMesh(parent, geometry, shellMat, [x, y, z], name);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.userData.shell = true;
    mesh.userData.noHighlight = false;
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry), edgeMat);
    mesh.add(edges);
    return mesh;
  }
  const shellBox = (p, w, h, d, x, y, z, name) => shell(p, new THREE.BoxGeometry(w, h, d), x, y, z, name);

  // ------------------------------------------------------------
  // INIT
  // ------------------------------------------------------------
  function init() {
    try {
      scene = new THREE.Scene();
      scene.background = new THREE.Color(0x080e19);
      scene.fog = new THREE.Fog(0x080e19, 20, 48);

      const w = Math.max(view.clientWidth, 1);
      const h = Math.max(view.clientHeight, 1);

      camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 100);

      // IMPORTANT: draw into the existing <canvas id="view"> instead of
      // appending a second canvas inside it (which is never displayed).
      renderer = new THREE.WebGLRenderer({ canvas: view, antialias: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.outputEncoding = THREE.sRGBEncoding;

      createLighting();
      createEnvironment();
      createEngine();
      createCar();
      createGearButtons();
      createCycleUI();
      createControls();
      createPartsList();

      setMode(false);
      setGear(0);
      updateCamera();

      window.addEventListener("resize", resize);
      if (window.ResizeObserver) new ResizeObserver(resize).observe(view);

      animate();
      requestAnimationFrame(hideLoading); // first frame has been drawn
    } catch (error) {
      showFailure(error && error.message ? error.message : String(error));
    }
  }

  // ------------------------------------------------------------
  // LIGHTING
  // ------------------------------------------------------------
  function createLighting() {
    scene.add(new THREE.HemisphereLight(0xcfe3ff, 0x0b1420, 0.9));

    const key = new THREE.DirectionalLight(0xffffff, 0.9);
    key.position.set(5, 10, 8);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -9;
    key.shadow.camera.right = 9;
    key.shadow.camera.top = 9;
    key.shadow.camera.bottom = -9;
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 40;
    scene.add(key);

    const blueLight = new THREE.PointLight(0x2589ff, 0.9, 25);
    blueLight.position.set(-5, 3, -3);
    scene.add(blueLight);

    const orangeLight = new THREE.PointLight(0xff7838, 0.7, 20);
    orangeLight.position.set(2, 2, 5);
    scene.add(orangeLight);
  }

  // ------------------------------------------------------------
  // ENVIRONMENT
  // ------------------------------------------------------------
  function createEnvironment() {
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), material(0x111b2a, 0.25, 0.85));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1.8;
    floor.receiveShadow = true;
    scene.add(floor);

    grid = new THREE.GridHelper(100, 100, 0x244365, 0x172b43);
    grid.position.y = -1.79;
    scene.add(grid);

    platformGroup = new THREE.Group();
    scene.add(platformGroup);

    const platform = new THREE.Mesh(new THREE.BoxGeometry(9, 0.18, 6), material(0x1c2a3c, 0.65, 0.4));
    platform.position.set(0, -1.7, 0);
    platform.receiveShadow = true;
    platformGroup.add(platform);

    const rail = material(0x2589ff, 0.6, 0.3);
    for (const x of [-4.4, 4.4]) {
      box(platformGroup, 0.045, 0.035, 5.8, rail, x, -1.6, 0);
    }
  }

  // ------------------------------------------------------------
  // ENGINE MODEL
  // ------------------------------------------------------------
  const moving = {
    crank: null,
    flywheel: null,
    spinners: [],     // clutch disc + gearbox shafts (spin about X with the engine)
    cams: [],
    lobes: [],
    pistons: [],
    intakeValves: [],
    exhaustValves: [],
    sparks: [],
    bores: [],
    wheels: [],
    fans: []
  };

  function createEngine() {
    engineGroup = new THREE.Group();
    engineGroup.position.y = 0.25;
    scene.add(engineGroup);

    // Cutaway housings (see-through so the moving parts show).
    shellBox(engineGroup, 3.5, 0.45, 2.15, 0, -1.1, 0, "block");        // crankcase
    shellBox(engineGroup, 3.15, 2.0, 1.75, 0, 0, 0, "block");           // main block
    shellBox(engineGroup, 2.9, 0.45, 1.6, 0, -1.55, 0, "block");        // oil pan

    for (const z of [-0.95, 0.95]) box(engineGroup, 3.7, 0.12, 0.15, mats.metal, 0, -1.34, z);

    for (let i = 0; i < CYLINDERS; i++) {
      const x = -1.15 + i * 0.77;
      const offset = FIRING_OFFSETS_DEG[i] * Math.PI / 180;

      // Combustion chamber / bore (glows during the power stroke).
      const boreMat = new THREE.MeshStandardMaterial({
        color: 0x344355, metalness: 0.6, roughness: 0.3,
        transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide
      });
      const bore = cylinder(engineGroup, 0.33, 0.33, 1.65, boreMat, x, 0.05, 0, "chamber", 32);
      bore.castShadow = false;
      bore.userData.noHighlight = true;
      moving.bores.push(bore);

      ring(engineGroup, 0.31, 0.035, mats.aluminum, x, 0.88, 0, "block");

      // Spark plug + glow.
      cylinder(engineGroup, 0.075, 0.075, 0.5, mats.white, x, 1.27, 0, "spark", 12);
      sphere(engineGroup, 0.09, mats.gold, x, 1.03, 0, "spark");
      const glow = sphere(engineGroup, 0.13, material(0x54c9ff, 0.1, 0.2), x, 0.94, 0, "spark");
      glow.material.emissive = new THREE.Color(0x168bff);
      glow.material.emissiveIntensity = 0;
      glow.userData.noHighlight = true;
      moving.sparks.push(glow);

      // Piston + rings.
      const piston = cylinder(engineGroup, 0.28, 0.28, 0.26, mats.metal, x, 0, 0, "piston", 32);
      const rings = [];
      for (let r = 0; r < 3; r++) rings.push(ring(engineGroup, 0.285, 0.014, mats.dark, x, 0, 0, "piston"));

      // Connecting rod (positions are updated every frame).
      const rodMesh = rod(engineGroup, [x, 0, 0], [x, -ROD_L, 0], 0.085, mats.gold, "rod");
      const rodTop = sphere(engineGroup, 0.12, mats.dark, x, 0, 0, "rod");
      const rodBottom = sphere(engineGroup, 0.14, mats.gold, x, -1, 0, "rod");

      moving.pistons.push({ mesh: piston, rings, rod: rodMesh, top: rodTop, bottom: rodBottom, x, offset });

      // Valves.
      const intakeValve = cylinder(engineGroup, 0.055, 0.055, 0.55, mats.blue, x - 0.15, 1.08, 0.22, "valve", 12);
      const exhaustValve = cylinder(engineGroup, 0.055, 0.055, 0.55, mats.orange, x + 0.15, 1.08, -0.22, "valve", 12);
      moving.intakeValves.push(intakeValve);
      moving.exhaustValves.push(exhaustValve);

      for (const v of [intakeValve, exhaustValve]) {
        ring(engineGroup, 0.09, 0.018, mats.metal, v.position.x, 1.38, v.position.z, "valve");
      }

      // Ports.
      rod(engineGroup, [x - 0.15, 1.0, 0.2], [x - 0.15, 1.0, 0.85], 0.11, mats.blue, "intake");
      rod(engineGroup, [x + 0.15, 1.0, -0.2], [x + 0.15, 1.0, -0.85], 0.11, mats.orange, "exhaust");

      // Crank throw discs.
      cylinder(engineGroup, 0.2, 0.2, 0.12, mats.gold, x, CRANK_Y, 0, "crank", 20).rotation.z = Math.PI / 2;
    }

    // Cylinder head + valve cover (also see-through).
    shellBox(engineGroup, 3.5, 0.4, 1.95, 0, 1.4, 0, "head");
    shellBox(engineGroup, 3.35, 0.38, 1.45, 0, 1.85, 0, "head");
    box(engineGroup, 2.8, 0.05, 0.08, mats.orange, 0, 2.08, 0, "head");

    for (let i = 0; i < 8; i++) {
      cylinder(engineGroup, 0.065, 0.065, 0.1, mats.gold, -1.45 + i * 0.415, 1.64, 0.83, "head", 8);
    }

    // Camshafts + lobes.
    for (const z of [-0.42, 0.42]) {
      const cam = cylinder(engineGroup, 0.11, 0.11, 3.4, mats.gold, 0, 1.85, z, "cam", 20);
      cam.rotation.z = Math.PI / 2;
      moving.cams.push(cam);

      for (let i = 0; i < CYLINDERS; i++) {
        const lobe = sphere(engineGroup, 0.15, mats.orange, -1.15 + i * 0.77, 1.85, z, "cam");
        lobe.userData.baseZ = z;
        lobe.userData.camOffset = i * Math.PI / 2;
        moving.lobes.push(lobe);
      }
    }

    // Crankshaft.
    moving.crank = cylinder(engineGroup, 0.15, 0.15, 3.9, mats.gold, 0, CRANK_Y, 0, "crank", 20);
    moving.crank.rotation.z = Math.PI / 2;

    // Flywheel + clutch + bell housing + gearbox.
    moving.flywheel = cylinder(engineGroup, 0.9, 0.9, 0.18, mats.dark, 1.95, CRANK_Y, 0, "flywheel", 48);
    moving.flywheel.rotation.z = Math.PI / 2;
    const fwRing = ring(engineGroup, 0.78, 0.07, mats.gold, 1.95, CRANK_Y, 0, "flywheel");
    fwRing.rotation.set(0, Math.PI / 2, 0);

    const clutchDisc = cylinder(engineGroup, 0.72, 0.72, 0.1, mats.orange, 2.15, CRANK_Y, 0, "clutch", 40);
    clutchDisc.rotation.z = Math.PI / 2;
    moving.spinners.push(clutchDisc);

    const starter = cylinder(engineGroup, 0.18, 0.18, 0.9, mats.black, 1.6, -0.5, 0.95, "flywheel", 20);
    starter.rotation.x = Math.PI / 2;

    const bell = shell(engineGroup, new THREE.CylinderGeometry(1.0, 1.0, 0.9, 40), 2.1, CRANK_Y, 0, "transmission");
    bell.rotation.z = Math.PI / 2;
    shellBox(engineGroup, 1.6, 1.15, 1.3, 3.35, CRANK_Y, 0, "transmission");

    const shaft = cylinder(engineGroup, 0.1, 0.1, 2.5, mats.gold, 3.45, CRANK_Y, 0, "transmission", 16);
    shaft.rotation.z = Math.PI / 2;
    moving.spinners.push(shaft);
    [[2.95, 0.34], [3.35, 0.26], [3.75, 0.4]].forEach(([gx, gr]) => {
      const gear = cylinder(engineGroup, gr, gr, 0.14, mats.metal, gx, CRANK_Y, 0, "transmission", 24);
      gear.rotation.z = Math.PI / 2;
      moving.spinners.push(gear);
    });

    // Oil drain plug.
    cylinder(engineGroup, 0.08, 0.08, 0.18, mats.gold, 0, -1.74, 0.75, "block", 12);

    // Manifolds + throttle body.
    box(engineGroup, 3.0, 0.25, 0.4, mats.blue, 0, 1.1, 1.15, "intake");
    box(engineGroup, 3.0, 0.25, 0.4, mats.orange, 0, 1.1, -1.15, "exhaust");
    cylinder(engineGroup, 0.3, 0.3, 0.55, mats.dark, -1.65, 1.1, 1.15, "intake").rotation.x = Math.PI / 2;

    // Radiator + fins.
    box(engineGroup, 0.35, 1.7, 1.8, mats.dark, -2.1, 0.3, 0, "radiator");
    for (let i = 0; i < 13; i++) {
      box(engineGroup, 0.04, 1.5, 1.65, mats.aluminum, -2.3, 0.3, -0.75 + i * 0.125, "radiator");
    }

    // Cooling fan (blades radiate out from the X axis, so it spins correctly).
    const fan = new THREE.Group();
    fan.position.set(-2.55, 0.3, 0);
    engineGroup.add(fan);
    cylinder(fan, 0.18, 0.18, 0.2, mats.gold, 0, 0, 0, "radiator").rotation.z = Math.PI / 2;
    for (let i = 0; i < 6; i++) {
      const pivot = new THREE.Group();
      pivot.rotation.x = i * Math.PI / 3;
      fan.add(pivot);
      box(pivot, 0.06, 0.7, 0.22, mats.blue, 0, 0.38, 0, "radiator");
    }
    moving.fans.push(fan);

    // Accessory belt.
    const belt = ring(engineGroup, 0.52, 0.055, mats.black, -1.65, -0.55, 0.95, "crank");
    belt.rotation.set(0, Math.PI / 2, 0);
  }

  // ------------------------------------------------------------
  // CAR
  // ------------------------------------------------------------
  function createCar() {
    carGroup = new THREE.Group();
    carGroup.scale.setScalar(1.4);
    carGroup.position.y = 1.04;       // puts the tyres on the floor
    scene.add(carGroup);

    bodyGroup = new THREE.Group();
    carGroup.add(bodyGroup);

    const ghost = (color) => new THREE.MeshStandardMaterial({
      color, metalness: 0.6, roughness: 0.25, transparent: true, opacity: 0.3, depthWrite: false
    });
    const noShadow = (m) => { m.castShadow = false; return m; };

    noShadow(box(bodyGroup, 6.7, 0.35, 2.5, ghost(0x354354), 0, -1.2, 0));
    noShadow(box(bodyGroup, 6.3, 0.65, 2.8, ghost(0x2a5aa0), 0, -0.85, 0));
    noShadow(box(bodyGroup, 3.1, 1.2, 2.3, ghost(0x2a6aa8), -0.4, -0.1, 0));

    // Headlights at the FRONT (-X, the radiator end); tail lights at the rear.
    for (const z of [-0.85, 0.85]) {
      const light = sphere(bodyGroup, 0.17, material(0xc9edff, 0.2, 0.15), -3.15, -0.85, z);
      light.material.emissive = new THREE.Color(0x8acfff);
      light.material.emissiveIntensity = 1.2;
      sphere(bodyGroup, 0.14, mats.red, 3.15, -0.85, z);
    }

    // Wheels: steer group -> spin group, so steering and rolling don't fight.
    for (const x of [-2.25, 2.25]) {
      for (const z of [-1.55, 1.55]) {
        const steer = new THREE.Group();
        steer.position.set(x, -1.45, z);
        carGroup.add(steer);

        const spin = new THREE.Group();
        steer.add(spin);

        cylinder(spin, 0.58, 0.58, 0.28, mats.rubber, 0, 0, 0, "wheel", 32).rotation.x = Math.PI / 2;
        cylinder(spin, 0.31, 0.31, 0.3, mats.aluminum, 0, 0, 0, "wheel", 24).rotation.x = Math.PI / 2;

        for (let i = 0; i < 5; i++) {
          const pivot = new THREE.Group();
          pivot.rotation.z = i * Math.PI * 2 / 5;
          spin.add(pivot);
          box(pivot, 0.09, 0.4, 0.34, mats.gold, 0, 0.2, 0);
        }

        moving.wheels.push({ steer, spin, front: x < 0 });
      }
    }

    // Driveshaft from the gearbox back to the rear axle.
    rod(carGroup, [1.5, -1.25, 0], [2.25, -1.25, 0], 0.1, mats.gold);
  }

  // ------------------------------------------------------------
  // UI BUILDERS
  // ------------------------------------------------------------
  function createGearButtons() {
    if (!gearsElement) return;
    gearsElement.innerHTML = "";
    ["N", 1, 2, 3, 4, 5].forEach((label, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.gear = i;
      b.textContent = label;
      gearsElement.appendChild(b);
    });
  }

  function createCycleUI() {
    if (!chipsElement) return;
    chipsElement.innerHTML = "";
    for (let i = 0; i < CYLINDERS; i++) {
      const chip = document.createElement("span");
      chip.dataset.s = "0";
      chip.textContent = `CYL ${i + 1} · INTAKE`;
      chipsElement.appendChild(chip);
    }
  }

  function createPartsList() {
    if (!partsPanel) return;
    partsPanel.innerHTML = "";
    Object.entries(PARTS).forEach(([key, info]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.part = key;
      button.textContent = info[0];
      button.addEventListener("click", () => selectPart(key));
      partsPanel.appendChild(button);
    });
    const count = document.querySelector(".parts-count");
    if (count) count.textContent = Object.keys(PARTS).length + " PARTS";
  }

  // ------------------------------------------------------------
  // CONTROLS
  // ------------------------------------------------------------
  function toggleEngine() {
    state.running = !state.running;
    if (state.running) state.rpm = Math.max(state.rpm, 300);
    if (startText) startText.textContent = state.running ? "STOP ENGINE" : "START ENGINE";
    if (startButton) startButton.classList.toggle("on", state.running);
    if (engineStatus) {
      engineStatus.classList.toggle("running", state.running);
      engineStatus.lastChild.textContent = state.running ? " ENGINE RUNNING" : " ENGINE OFF";
    }
  }

  function resetCar() {
    state.speed = 0;
    state.distance = 0;
    state.steering = 0;
    state.keyThrottle = 0;
    setGear(0);
  }

  function setCameraGoal(angle, elevation, distance) {
    camGoal = { angle, elevation, distance };
  }

  function homeCamera() {
    setCameraGoal(-0.7, 0.45, state.driveMode ? 17 : 12);
  }

  function createControls() {
    if (startButton) startButton.addEventListener("click", toggleEngine);

    if (throttleInput) {
      const sync = () => {
        state.throttle = Number(throttleInput.value) / 100;
        if (throttleOutput) throttleOutput.textContent = Math.round(state.throttle * 100) + "%";
      };
      throttleInput.addEventListener("input", sync);
      sync();
    }

    if (slowInput) {
      const sync = () => { state.slowMotion = slowInput.checked ? 0.2 : 1; };
      slowInput.addEventListener("change", sync);
      sync();
    }

    if (autoInput) {
      const sync = () => { state.automatic = autoInput.checked; };
      autoInput.addEventListener("change", sync);
      sync();
    }

    if (engineModeButton) engineModeButton.addEventListener("click", () => setMode(false));
    if (driveModeButton) driveModeButton.addEventListener("click", () => setMode(true));

    if (gearsElement) {
      gearsElement.addEventListener("click", (event) => {
        const button = event.target.closest("[data-gear]");
        if (button) setGear(Number(button.dataset.gear));
      });
    }

    if (resetCameraButton) resetCameraButton.addEventListener("click", homeCamera);
    if (camFrontButton) camFrontButton.addEventListener("click", () => setCameraGoal(-Math.PI / 2, 0.12, state.driveMode ? 17 : 11));
    if (camSideButton) camSideButton.addEventListener("click", () => setCameraGoal(0, 0.1, state.driveMode ? 17 : 12));
    if (camTopButton) camTopButton.addEventListener("click", () => setCameraGoal(0, 1.3, state.driveMode ? 18 : 13));

    if (toggleBodyButton) {
      toggleBodyButton.addEventListener("click", () => {
        state.bodyHidden = !state.bodyHidden;
        if (bodyGroup) bodyGroup.visible = !state.bodyHidden;
        toggleBodyButton.textContent = state.bodyHidden ? "SHOW BODY" : "HIDE BODY";
      });
    }

    // Keyboard.
    window.addEventListener("keydown", (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const tag = event.target && event.target.tagName;
      const inField = tag === "INPUT" || tag === "BUTTON" || tag === "TEXTAREA" || tag === "SELECT";

      state.keys[event.code] = true;

      if (event.code === "Space" && !inField) {
        event.preventDefault();
        toggleEngine();
      }

      if (!inField && event.code.startsWith("Arrow")) event.preventDefault();

      if (event.repeat) return;

      if (event.code === "KeyE") setGear(state.gear + 1);
      if (event.code === "KeyQ") setGear(state.gear - 1);
      if (event.code === "KeyN") setGear(0);
      if (event.code === "KeyR") resetCar();

      if (event.code.startsWith("Digit")) {
        const n = Number(event.code.slice(5));
        if (n >= 1 && n <= 5) setGear(n);
      }
    });

    window.addEventListener("keyup", (event) => { state.keys[event.code] = false; });
    window.addEventListener("blur", () => { state.keys = {}; });

    // Mouse / touch orbit.
    const canvas = renderer.domElement;

    canvas.addEventListener("pointerdown", (event) => {
      state.mouseDown = true;
      state.dragging = false;
      state.lastX = event.clientX;
      state.lastY = event.clientY;
      camGoal = null;
      canvas.setPointerCapture(event.pointerId);
      hideTip();
    });

    canvas.addEventListener("pointermove", (event) => {
      if (!state.mouseDown) { hoverPart(event); return; }

      const dx = event.clientX - state.lastX;
      const dy = event.clientY - state.lastY;
      if (Math.abs(dx) + Math.abs(dy) > 3) state.dragging = true;

      state.cameraAngle -= dx * 0.006;
      state.cameraElevation = clamp(state.cameraElevation + dy * 0.004, -0.15, 1.35);
      state.lastX = event.clientX;
      state.lastY = event.clientY;
      updateCamera();
    });

    canvas.addEventListener("pointerup", (event) => {
      if (state.mouseDown && !state.dragging) {
        const key = pickPart(event);
        if (key) selectPart(key);
      }
      state.mouseDown = false;
    });

    canvas.addEventListener("pointerleave", hideTip);

    canvas.addEventListener("wheel", (event) => {
      event.preventDefault();
      camGoal = null;
      state.cameraDistance = clamp(state.cameraDistance + event.deltaY * 0.008, 5, 24);
      updateCamera();
    }, { passive: false });

    canvas.addEventListener("dblclick", homeCamera);
  }

  // ------------------------------------------------------------
  // MODE + GEARS
  // ------------------------------------------------------------
  function setMode(drive) {
    state.driveMode = drive;

    if (engineModeButton) engineModeButton.classList.toggle("active", !drive);
    if (driveModeButton) driveModeButton.classList.toggle("active", drive);

    if (carGroup) carGroup.visible = drive;
    if (platformGroup) platformGroup.visible = !drive;
    if (grid && !drive) grid.position.x = 0;

    if (viewTitle) viewTitle.textContent = drive ? "DRIVE SIMULATOR" : "ENGINE EXPLORER";
    if (viewSubtitle) viewSubtitle.textContent = drive ? "VEHICLE DYNAMICS VISUALIZATION" : "LIVE 3D POWERTRAIN VISUALIZATION";
    if (stageMode) stageMode.textContent = drive ? "VEHICLE / REAR-WHEEL DRIVE" : "ENGINE SYSTEM / CUTAWAY";

    homeCamera();
  }

  function setGear(gear) {
    state.gear = clamp(Math.round(gear), 0, 5);
    state.shiftTimer = 0.7;

    const label = state.gear === 0 ? "N" : String(state.gear);
    if (gearDisplay) gearDisplay.textContent = label;
    if (gearText) gearText.textContent = GEAR_TEXT[state.gear];
    if (clutchState) clutchState.textContent = state.gear === 0 ? "DISENGAGED" : "ENGAGED";

    if (gearsElement) {
      gearsElement.querySelectorAll("[data-gear]").forEach((b) => {
        b.classList.toggle("on", Number(b.dataset.gear) === state.gear);
      });
    }
  }

  // ------------------------------------------------------------
  // PART INSPECTION
  // ------------------------------------------------------------
  function selectPart(key) {
    const info = PARTS[key];
    if (!info) return;
    state.selected = key;

    if (detailPanel) {
      detailPanel.innerHTML = `<div class="detail-icon">◈</div><b>${info[0].toUpperCase()}</b><p>${info[1]}</p>`;
    }

    if (partsPanel) {
      partsPanel.querySelectorAll("button").forEach((b) => b.classList.toggle("sel", b.dataset.part === key));
    }

    engineParts.forEach((mesh) => {
      if (mesh.userData.noHighlight || !mesh.material.emissive) return;
      const on = mesh.userData.part === key;
      mesh.material.emissive.setHex(0x167bff);
      mesh.material.emissiveIntensity = on ? (mesh.userData.shell ? 0.25 : 0.55) : 0;
      if (mesh.userData.shell) mesh.material.opacity = on ? 0.3 : 0.14;
    });
  }

  function isShown(object) {
    while (object) {
      if (!object.visible) return false;
      object = object.parent;
    }
    return true;
  }

  function pickPart(event) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);

    const hits = raycaster.intersectObjects(clickableParts, false).filter((h) => isShown(h.object));
    if (!hits.length) return null;

    // The see-through housings enclose everything, so prefer solid parts.
    const solid = hits.find((h) => !h.object.userData.shell);
    return (solid || hits[0]).object.userData.part || null;
  }

  function hoverPart(event) {
    if (!tip) return;
    const key = pickPart(event);
    if (!key) { hideTip(); return; }
    const rect = view.parentElement.getBoundingClientRect();
    tip.textContent = PARTS[key][0].toUpperCase();
    tip.style.display = "block";
    tip.style.left = event.clientX - rect.left + 14 + "px";
    tip.style.top = event.clientY - rect.top + 14 + "px";
  }

  function hideTip() {
    if (tip) tip.style.display = "none";
  }

  // ------------------------------------------------------------
  // CAMERA
  // ------------------------------------------------------------
  function updateCamera() {
    if (!camera) return;
    const horizontal = Math.cos(state.cameraElevation) * state.cameraDistance;
    camera.position.set(
      camTarget.x + Math.sin(state.cameraAngle) * horizontal,
      camTarget.y + Math.sin(state.cameraElevation) * state.cameraDistance,
      camTarget.z + Math.cos(state.cameraAngle) * horizontal
    );
    camera.lookAt(camTarget);
  }

  function resize() {
    if (!renderer || !camera) return;
    const width = view.clientWidth;
    const height = view.clientHeight;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }

  // ------------------------------------------------------------
  // SIMULATION
  // ------------------------------------------------------------
  const effectiveThrottle = () => Math.max(state.throttle, state.keyThrottle);

  // Position in the 720° four-stroke cycle for a cylinder (0 = start of intake).
  function cycleDeg(i) {
    const d = (state.engineAngle * 180 / Math.PI - FIRING_OFFSETS_DEG[i]) % 720;
    return (d + 720) % 720;
  }

  // Smooth valve lift curve over a window of the cycle.
  function lift(cycle, start, length, max) {
    const d = (((cycle - start) % 720) + 720) % 720;
    return d < length ? Math.sin(Math.PI * d / length) * max : 0;
  }

  function updateEngine(dt) {
    const thr = effectiveThrottle();
    const ratio = GEAR_RATIOS[state.gear];
    const coupled = state.driveMode && state.gear > 0 && state.running;

    let target = 0;
    let rate = 4;
    if (state.running) {
      if (coupled) {
        target = Math.max(IDLE_RPM, state.speed * ratio / KMH_PER_RPM);
        target = Math.min(target, MAX_RPM);
        rate = 8;
      } else {
        target = IDLE_RPM + thr * (MAX_RPM - IDLE_RPM);
        rate = 3.5;
      }
    }
    state.rpm = lerp(state.rpm, target, Math.min(dt * rate, 1));
    if (!state.running && state.rpm < 5) state.rpm = 0;

    const omega = (state.rpm / 60) * Math.PI * 2 * VISUAL_RPM_SCALE * state.slowMotion;
    state.engineAngle += omega * dt;
    state.camAngle += omega * 0.5 * dt;

    if (moving.crank) moving.crank.rotation.x = state.engineAngle;
    if (moving.flywheel) moving.flywheel.rotation.x = state.engineAngle;
    moving.spinners.forEach((s) => { s.rotation.x = state.engineAngle; });
    moving.cams.forEach((c) => { c.rotation.x = state.camAngle; });

    moving.lobes.forEach((lobe) => {
      const a = state.camAngle + lobe.userData.camOffset;
      lobe.position.y = 1.85 + Math.cos(a) * 0.07;
      lobe.position.z = lobe.userData.baseZ + Math.sin(a) * 0.07;
    });

    moving.pistons.forEach((p, i) => {
      // Crank-slider kinematics: constant rod length, pin orbiting the crank axis.
      const a = state.engineAngle - p.offset;
      const pinY = CRANK_Y + CRANK_R * Math.cos(a);
      const pinZ = CRANK_R * Math.sin(a);
      const wristY = pinY + Math.sqrt(ROD_L * ROD_L - pinZ * pinZ);
      const pistonY = wristY + 0.1;

      p.mesh.position.y = pistonY;
      p.rings.forEach((r, k) => { r.position.y = pistonY + (k - 1) * 0.065; });

      const start = new THREE.Vector3(p.x, wristY, 0);
      const end = new THREE.Vector3(p.x, pinY, pinZ);
      const dir = new THREE.Vector3().subVectors(end, start);
      const len = dir.length();

      p.rod.position.copy(start).add(end).multiplyScalar(0.5);
      p.rod.scale.y = len / ROD_L;
      p.rod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      p.top.position.copy(start);
      p.bottom.position.copy(end);

      // Valves, spark and combustion glow follow this cylinder's own 720° cycle.
      const c = cycleDeg(i);
      const run = state.rpm > 20;

      moving.intakeValves[i].position.y = 1.08 - lift(c, -10, 220, 0.14);
      moving.exhaustValves[i].position.y = 1.08 - lift(c, 510, 220, 0.14);

      const sparkAge = (((c - 355) % 720) + 720) % 720;
      moving.sparks[i].material.emissiveIntensity = run && sparkAge < 28 ? 5 : 0;

      const burn = run && c >= 360 && c < 500 ? 1 - (c - 360) / 140 : 0;
      const bore = moving.bores[i];
      const selectedGlow = state.selected === "chamber" ? 0.45 : 0;
      bore.material.emissive.setHex(burn > 0.02 ? 0xff6a1a : 0x167bff);
      bore.material.emissiveIntensity = Math.max(burn * 1.2, selectedGlow);
    });

    moving.fans.forEach((fan) => { fan.rotation.x += omega * dt * 6; });
  }

  function updateDriving(dt) {
    if (!state.driveMode) {
      state.speed = lerp(state.speed, 0, Math.min(dt * 2, 1));
      if (state.speed < 0.05) state.speed = 0;
    } else {
      const thr = effectiveThrottle();
      const ratio = GEAR_RATIOS[state.gear];
      const braking = state.keys.KeyS || state.keys.ArrowDown;

      let accel = 0;
      if (state.running && state.gear > 0) {
        const torque = 0.55 + 0.45 * Math.sin(Math.PI * clamp((state.rpm - 1000) / 5500, 0, 1));
        const limiter = state.rpm > MAX_RPM - 150 ? 0 : 1;
        accel += thr * ratio * 4.0 * torque * limiter;
        accel -= (1 - thr) * ratio * 0.9 * (state.speed > 0 ? 1 : 0); // engine braking
      }
      accel -= 0.00006 * state.speed * state.speed + (state.speed > 0 ? 0.15 : 0); // drag + rolling
      if (braking) accel -= 30;

      state.speed = clamp(state.speed + accel * dt, 0, 240);

      // Automatic gearbox.
      if (state.automatic && state.running) {
        state.shiftTimer -= dt;
        if (state.gear === 0) {
          if (thr > 0.05) setGear(1);
        } else if (state.shiftTimer <= 0) {
          if (state.rpm > 6000 && state.gear < 5) setGear(state.gear + 1);
          else if (state.rpm < 1500 && state.gear > 1 && state.speed > 1) setGear(state.gear - 1);
        }
      }

      // Steering (front wheels only).
      const steerInput =
        ((state.keys.KeyA || state.keys.ArrowLeft) ? 1 : 0) -
        ((state.keys.KeyD || state.keys.ArrowRight) ? 1 : 0);
      state.steering = lerp(state.steering, steerInput * 0.5, Math.min(dt * 6, 1));
    }

    // Wheel roll, steering angle and the scrolling floor.
    moving.wheels.forEach((w) => {
      w.spin.rotation.z += state.speed * 0.25 * dt;
      w.steer.rotation.y = w.front ? state.steering : 0;
    });

    state.distance += state.speed * 0.2 * dt;
    if (grid && state.driveMode) grid.position.x = state.distance % 1;
  }

  function updateThermals(dt) {
    const targetTemp = state.running ? 90 : 22;
    const heatRate = state.running ? 0.9 + (state.rpm / MAX_RPM) * 1.5 : 0.15;
    state.coolant += (targetTemp - state.coolant) * Math.min(dt * heatRate * 0.05, 1);

    const targetOil = state.running ? 1.0 + (state.rpm / MAX_RPM) * 3.5 : 0;
    state.oil = lerp(state.oil, targetOil, Math.min(dt * 3, 1));
  }

  // ------------------------------------------------------------
  // UI UPDATES
  // ------------------------------------------------------------
  function updateUI() {
    if (rpmElement) rpmElement.textContent = Math.round(state.rpm).toLocaleString();
    if (powerBar) powerBar.style.width = clamp((state.rpm / 6500) * 100, 0, 100) + "%";
    if (speedElement) speedElement.textContent = Math.round(state.speed);
    if (oilElement) oilElement.textContent = state.oil.toFixed(1);

    if (tempElement) tempElement.textContent = Math.round(state.coolant);
    if (tempStateElement) {
      const t = state.coolant;
      tempStateElement.textContent = t < 60 ? "COLD" : t < 80 ? "WARMING" : t <= 100 ? "NORMAL" : "HOT";
    }

    // Four-stroke list follows cylinder 1; chips show every cylinder.
    if (strokesElement) {
      const stage = Math.floor(cycleDeg(0) / 180) % 4;
      Array.from(strokesElement.children).forEach((row, i) => row.classList.toggle("act", state.rpm > 20 && i === stage));
    }

    if (chipsElement) {
      Array.from(chipsElement.children).forEach((chip, i) => {
        const stage = Math.floor(cycleDeg(i) / 180) % 4;
        const text = `CYL ${i + 1} · ${STROKES[stage]}`;
        if (chip.textContent !== text) chip.textContent = text;
        chip.dataset.s = stage;
      });
    }
  }

  // ------------------------------------------------------------
  // LOOP
  // ------------------------------------------------------------
  function frame() {
    animationFrame = requestAnimationFrame(frame);
    if (document.hidden) return;

    const dt = Math.min(clock.getDelta(), 0.05);

    // W / Up ramps a key throttle on top of the slider.
    const wDown = state.keys.KeyW || state.keys.ArrowUp;
    state.keyThrottle = clamp(state.keyThrottle + (wDown ? 3 : -4) * dt, 0, 1);

    if (camGoal) {
      const k = 1 - Math.exp(-dt * 6);
      state.cameraAngle = lerp(state.cameraAngle, camGoal.angle, k);
      state.cameraElevation = lerp(state.cameraElevation, camGoal.elevation, k);
      state.cameraDistance = lerp(state.cameraDistance, camGoal.distance, k);
      if (Math.abs(state.cameraAngle - camGoal.angle) < 0.002 &&
          Math.abs(state.cameraElevation - camGoal.elevation) < 0.002 &&
          Math.abs(state.cameraDistance - camGoal.distance) < 0.02) camGoal = null;
      updateCamera();
    }

    updateEngine(dt);
    updateDriving(dt);
    updateThermals(dt);
    updateUI();

    renderer.render(scene, camera);
  }

  function animate() {
    if (animationFrame !== null) cancelAnimationFrame(animationFrame);
    clock.getDelta();
    frame();
  }

  window.addEventListener("beforeunload", () => {
    if (animationFrame !== null) cancelAnimationFrame(animationFrame);
    if (renderer) renderer.dispose();
  });

  init();
})();
