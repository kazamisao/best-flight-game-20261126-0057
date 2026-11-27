// The STOL cargo plane, built from primitives so it reads as assembled:
// aluminium panels with seams, a braced high wing, fixed gear and a cargo
// crate strapped under the belly. Uses the global THREE from the vendored
// three.min.js classic script. One file, one job: the aircraft mesh.
export function buildAircraft(cargoColor = '#d8b25a') {
  const g = new THREE.Group();
  const alu = new THREE.MeshLambertMaterial({ color: 0xc9ced4 });
  const aluDark = new THREE.MeshLambertMaterial({ color: 0x9aa1ab });
  const seam = new THREE.MeshLambertMaterial({ color: 0x6b7280 });
  const amber = new THREE.MeshLambertMaterial({ color: 0xffb347, emissive: 0xcc7a00 });
  const dark = new THREE.MeshLambertMaterial({ color: 0x2e3138 });
  const glass = new THREE.MeshLambertMaterial({ color: 0x9fd4e0, emissive: 0x2a4a55 });

  const box = (w, h, d, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };

  // Fuselage: nose forward is +x. Panel seams read as riveted plates.
  box(4.6, 1.1, 1.1, alu, 0, 0, 0);
  box(4.62, 0.06, 1.12, seam, -0.9, 0.3, 0);
  box(4.62, 0.06, 1.12, seam, 0.9, 0.3, 0);
  box(0.06, 1.12, 1.12, seam, -0.3, 0, 0);
  box(0.06, 1.12, 1.12, seam, 1.1, 0, 0);
  // Nose + windscreen, slightly darker cowling.
  box(0.9, 0.95, 0.95, aluDark, 2.5, -0.02, 0);
  box(0.7, 0.55, 0.9, glass, 1.7, 0.32, 0);
  // Tail cone and fin.
  box(1.4, 0.5, 0.5, alu, -2.7, 0.15, 0);
  box(0.08, 1.1, 0.7, aluDark, -3.2, 0.6, 0);
  box(1.2, 0.08, 1.9, aluDark, -2.9, 0.35, 0); // horizontal stabiliser

  // High wing with visible struts and panel joints.
  box(1.5, 0.12, 7.6, alu, 0.2, 0.72, 0);
  box(0.1, 0.14, 7.62, seam, 0.2, 0.72, -1.9);
  box(0.1, 0.14, 7.62, seam, 0.2, 0.72, 1.9);
  const strutGeo = new THREE.CylinderGeometry(0.05, 0.05, 1.15, 6);
  for (const s of [-1, 1]) {
    const strut = new THREE.Mesh(strutGeo, aluDark);
    strut.position.set(0.2, 0.15, s * 1.6);
    strut.rotation.x = s * 0.5;
    g.add(strut);
  }
  // Amber wingtip lights.
  for (const s of [-1, 1]) {
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), amber);
    tip.position.set(0.2, 0.72, s * 3.8);
    g.add(tip);
  }

  // Propeller: hub + two blades, spins in the loop.
  const prop = new THREE.Group();
  prop.position.set(3.05, -0.02, 0);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.25, 10), dark);
  hub.rotation.z = Math.PI / 2;
  prop.add(hub);
  const bladeGeo = new THREE.BoxGeometry(0.06, 1.5, 0.22);
  for (const a of [0, Math.PI]) {
    const blade = new THREE.Mesh(bladeGeo, dark);
    blade.rotation.x = a;
    blade.position.y = 0;
    prop.add(blade);
  }
  g.add(prop);
  g.userData.prop = prop;

  // Fixed gear: two main wheels + tail wheel, with struts.
  const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.22, 14);
  wheelGeo.rotateX(Math.PI / 2);
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.85, 6), aluDark);
    leg.position.set(0.9, -0.85, s * 0.75);
    leg.rotation.x = s * 0.25;
    g.add(leg);
    const wheel = new THREE.Mesh(wheelGeo, dark);
    wheel.position.set(0.9, -1.2, s * 0.85);
    g.add(wheel);
  }
  const tailWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 10), dark);
  tailWheel.rotation.x = Math.PI / 2;
  tailWheel.position.set(-2.9, -0.55, 0);
  g.add(tailWheel);

  // Cargo crate strapped under the belly — the load you can see.
  const crateMat = new THREE.MeshLambertMaterial({ color: new THREE.Color(cargoColor) });
  box(1.3, 0.7, 1.0, crateMat, -0.4, -0.85, 0);
  box(1.32, 0.08, 1.02, seam, -0.4, -0.55, 0);

  g.userData.crateMat = crateMat;
  return g;
}

/** Recolour the visible crate when the cargo changes. */
export function setCargoColor(aircraft, color) {
  aircraft.userData.crateMat.color.set(color);
}
