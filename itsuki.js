// --- SISTEMA DE HABILIDADES DE ITSUKI (itsuki.js) ---

const ITSUKI_BASE_DAMAGE = 25;
const COLOR_GREY_LIGHT = 0xd3d3d3;

const itsukiCooldowns = {
    SPEC: false,
    ACT1: false,
    ACT2: false,
    ACT3: false,
    ACT4: false
};

const itsukiIntervals = {};
let itsukiActiveFrames = [];
let itsukiAct4BallCount = 3;

function getItsukiTargets() {
    const targets = [];
    if (typeof dummyMesh !== 'undefined' && dummyMesh) {
        targets.push(dummyMesh);
    }
    if (window.RemotePlayers && typeof window.RemotePlayers === 'object') {
        Object.values(window.RemotePlayers).forEach((rem) => {
            if (rem && rem.visible) targets.push(rem);
        });
    }
    return targets;
}

function createItsukiEfectoMaterial(opacity = 0.85, transparent = true) {
    return new THREE.MeshBasicMaterial({
        color: COLOR_GREY_LIGHT,
        transparent: transparent,
        opacity: opacity,
        side: THREE.DoubleSide
    });
}

function disposeMesh(mesh, parentScene) {
    if (!mesh) return;
    if (parentScene) parentScene.remove(mesh);
    mesh.traverse(child => {
        if (child.isMesh) {
            if (child.geometry) child.geometry.dispose();
            if (child.material) {
                if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
                else child.material.dispose();
            }
        }
    });
}

function applyItsukiDamage(damage, playerGroup, specificTarget = null) {
    const attackerPos = playerGroup ? playerGroup.position : null;
    if (specificTarget && specificTarget.userData && specificTarget.userData.isRemotePlayer) {
        if (typeof window.receivePlayerDamage === 'function') {
            window.receivePlayerDamage(damage, attackerPos, true, false, window.scene, specificTarget, false);
        }
        return;
    }
    if (typeof receiveDamage === 'function') {
        receiveDamage(damage, attackerPos, true);
    }
}

function triggerItsukiCooldown(btnId, durationSeconds, cdKey) {
    if (itsukiCooldowns[cdKey]) return;
    itsukiCooldowns[cdKey] = true;

    const btn = document.getElementById(btnId);
    if (!btn) return;

    let overlay = btn.querySelector('.cd-overlay');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.className = 'cd-overlay';
        btn.appendChild(overlay);
    }

    let timeLeft = durationSeconds;
    overlay.textContent = timeLeft;

    if (itsukiIntervals[cdKey]) clearInterval(itsukiIntervals[cdKey]);

    itsukiIntervals[cdKey] = setInterval(() => {
        timeLeft--;
        if (timeLeft > 0) {
            overlay.textContent = timeLeft;
        } else {
            clearInterval(itsukiIntervals[cdKey]);
            itsukiIntervals[cdKey] = null;
            if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
            itsukiCooldowns[cdKey] = false;
        }
    }, 1000);
}

function canUseItsukiSkill(activeActions) {
    if (typeof ACTIONS !== 'undefined' && (activeActions & ACTIONS.BLOQUEAR)) return false;
    return true;
}

function resetItsukiState(scene, playerGroup) {
    itsukiActiveFrames.forEach(id => cancelAnimationFrame(id));
    itsukiActiveFrames = [];

    Object.keys(itsukiIntervals).forEach(key => {
        if (itsukiIntervals[key]) {
            clearInterval(itsukiIntervals[key]);
            itsukiIntervals[key] = null;
        }
    });

    Object.keys(itsukiCooldowns).forEach(key => {
        itsukiCooldowns[key] = false;
    });

    itsukiAct4BallCount = 3;
}

function useItsukiSpecial(playerGroup, activeActions) {
    if (!canUseItsukiSkill(activeActions) || itsukiCooldowns.SPEC) return;
    triggerItsukiCooldown('specBtn', 17, 'SPEC');

    if (typeof triggerSkillAnimation === 'function') triggerSkillAnimation(playerGroup, 'SPEC');

    if (itsukiAct4BallCount < 10) {
        itsukiAct4BallCount++;
    }

    const scene = playerGroup.parent || (typeof window.scene !== 'undefined' ? window.scene : null);
    if (scene) {
        const aura = new THREE.Mesh(
            new THREE.SphereGeometry(0.8, 16, 16),
            createItsukiEfectoMaterial(0.5)
        );
        aura.position.copy(playerGroup.position).add(new THREE.Vector3(0, 0.8, 0));
        scene.add(aura);

        setTimeout(() => disposeMesh(aura, scene), 250);
    }
}

function useItsukiAct1(playerGroup, scene, activeActions) {
    if (!canUseItsukiSkill(activeActions) || itsukiCooldowns.ACT1) return;
    triggerItsukiCooldown('act1', 22, 'ACT1');

    if (typeof triggerSkillAnimation === 'function') triggerSkillAnimation(playerGroup, 'ACT1');

    const cloneMat = createItsukiEfectoMaterial(0.65);
    const clone = playerGroup.clone(true);
    clone.traverse(child => {
        if (child.isMesh) child.material = cloneMat;
    });

    clone.position.copy(playerGroup.position);
    clone.rotation.copy(playerGroup.rotation);
    scene.add(clone);

    setTimeout(() => {
        const explosionPos = clone.position.clone();
        disposeMesh(clone, scene);

        const radius = 3.0;
        const explosionMesh = new THREE.Mesh(
            new THREE.SphereGeometry(radius, 16, 16),
            createItsukiEfectoMaterial(0.8)
        );
        explosionMesh.position.copy(explosionPos).add(new THREE.Vector3(0, 0.8, 0));
        scene.add(explosionMesh);

        setTimeout(() => disposeMesh(explosionMesh, scene), 200);

        const targets = getItsukiTargets();
        for (const target of targets) {
            const enemyPos = target.position.clone();
            if (explosionPos.distanceTo(enemyPos) <= radius) {
                applyItsukiDamage(ITSUKI_BASE_DAMAGE * 1.40, playerGroup, target);
            }
        }
    }, 1500);
}

function useItsukiAct2(playerGroup, scene, activeActions) {
    if (!canUseItsukiSkill(activeActions) || itsukiCooldowns.ACT2) return;
    triggerItsukiCooldown('act2', 18, 'ACT2');

    if (typeof triggerSkillAnimation === 'function') triggerSkillAnimation(playerGroup, 'ACT2');

    const maxRadius = 5.5;
    const duration = 0.4;

    const ringGeo = new THREE.RingGeometry(0.2, 0.8, 32).rotateX(-Math.PI / 2);
    const ringMat = createItsukiEfectoMaterial(0.85);
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.copy(playerGroup.position);
    ring.position.y = 0.1;

    scene.add(ring);

    const startTime = performance.now();
    let frameId;

    function animateWave(now) {
        const progress = Math.min((now - startTime) / 1000 / duration, 1.0);
        const scale = progress * maxRadius;

        ring.scale.setScalar(scale);
        ringMat.opacity = 0.85 * (1 - progress);

        if (progress < 1.0) {
            frameId = requestAnimationFrame(animateWave);
            itsukiActiveFrames.push(frameId);
        } else {
            const targets = getItsukiTargets();
            for (const target of targets) {
                if (playerGroup.position.distanceTo(target.position) <= maxRadius) {
                    if (typeof applyBlindEffect === 'function') {
                        applyBlindEffect(target, 2000);
                    } else if (typeof applyBlind === 'function') {
                        applyBlind(target, 2000);
                    }
                }
            }
            disposeMesh(ring, scene);
        }
    }

    frameId = requestAnimationFrame(animateWave);
    itsukiActiveFrames.push(frameId);
}

function useItsukiAct3(playerGroup, scene, activeActions) {
    if (!canUseItsukiSkill(activeActions) || itsukiCooldowns.ACT3) return;
    triggerItsukiCooldown('act3', 20, 'ACT3');

    if (typeof triggerSkillAnimation === 'function') triggerSkillAnimation(playerGroup, 'ACT3');

    const clonesList = [];
    const cloneMat = createItsukiEfectoMaterial(0.65);

    function spawnTripleClone() {
        const clone = playerGroup.clone(true);
        clone.traverse(child => {
            if (child.isMesh) child.material = cloneMat;
        });

        clone.position.copy(playerGroup.position);
        clone.rotation.copy(playerGroup.rotation);
        scene.add(clone);
        clonesList.push(clone);
    }

    spawnTripleClone();
    setTimeout(() => spawnTripleClone(), 1600);
    setTimeout(() => spawnTripleClone(), 3200);

    setTimeout(() => {
        clonesList.forEach(clone => {
            if (!clone) return;

            const explosionPos = clone.position.clone();
            disposeMesh(clone, scene);

            const radius = 2.5;
            const explosionMesh = new THREE.Mesh(
                new THREE.SphereGeometry(radius, 16, 16),
                createItsukiEfectoMaterial(0.75)
            );
            explosionMesh.position.copy(explosionPos).add(new THREE.Vector3(0, 0.8, 0));
            scene.add(explosionMesh);

            setTimeout(() => disposeMesh(explosionMesh, scene), 200);

            const targets = getItsukiTargets();
            for (const target of targets) {
                const enemyPos = target.position.clone();
                if (explosionPos.distanceTo(enemyPos) <= radius) {
                    applyItsukiDamage(ITSUKI_BASE_DAMAGE * 0.10, playerGroup, target);
                }
            }
        });
    }, 5000);
}

function useItsukiAct4(playerGroup, scene, activeActions) {
    if (!canUseItsukiSkill(activeActions) || itsukiCooldowns.ACT4) return;
    triggerItsukiCooldown('act4', 22, 'ACT4');

    if (typeof triggerSkillAnimation === 'function') triggerSkillAnimation(playerGroup, 'ACT4');

    const ballsToShoot = itsukiAct4BallCount;
    itsukiAct4BallCount = 3;

    for (let i = 0; i < ballsToShoot; i++) {
        setTimeout(() => {
            spawnItsukiEnergyBall(playerGroup, scene);
        }, i * 160);
    }
}

function spawnItsukiEnergyBall(playerGroup, scene) {
    const dir = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), playerGroup.rotation.y).normalize();

    const ballGeo = new THREE.SphereGeometry(0.3, 16, 16);
    const ballMat = createItsukiEfectoMaterial(0.9);
    const ball = new THREE.Mesh(ballGeo, ballMat);

    ball.position.copy(playerGroup.position).add(new THREE.Vector3(0, 0.8, 0)).addScaledVector(dir, 0.5);
    scene.add(ball);

    const speed = 15.0;
    const maxDist = 14.0;
    let traveledDist = 0;
    let lastTime = performance.now();
    let frameId;

    function animateBall(now) {
        const dt = Math.min((now - lastTime) / 1000, 0.1);
        lastTime = now;

        const step = speed * dt;
        ball.position.addScaledVector(dir, step);
        traveledDist += step;

        let hitTarget = null;
        const targets = getItsukiTargets();

        for (const target of targets) {
            const enemyPos = target.position.clone().add(new THREE.Vector3(0, 0.8, 0));
            if (ball.position.distanceTo(enemyPos) <= 0.8) {
                hitTarget = target;
                applyItsukiDamage(ITSUKI_BASE_DAMAGE * 1.15, playerGroup, target);
                break;
            }
        }

        if (hitTarget) {
            const hitFx = new THREE.Mesh(
                new THREE.SphereGeometry(0.4, 12, 12),
                createItsukiEfectoMaterial(0.9)
            );
            hitFx.position.copy(ball.position);
            scene.add(hitFx);
            setTimeout(() => disposeMesh(hitFx, scene), 100);
        }

        if (hitTarget || traveledDist >= maxDist) {
            disposeMesh(ball, scene);
        } else {
            frameId = requestAnimationFrame(animateBall);
            itsukiActiveFrames.push(frameId);
        }
    }

    frameId = requestAnimationFrame(animateBall);
    itsukiActiveFrames.push(frameId);
}

