// --- SISTEMA DE HABILIDADES Y COOLDOWNS PARA KAI (hb.js) ---

const BASE_DAMAGE = 25;

const cooldowns = {
    SPEC: false,
    ACT1: false,
    ACT2: false,
    ACT3: false,
    ACT4: false
};

window.activeProjectiles = window.activeProjectiles || [];
let act2ChargeStartTime = 0;

function getKaiDamageTargets() {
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

function createKaiSkillMaterial() {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#870913';
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 4;

    for (let i = 0; i < 8; i++) {
        ctx.beginPath();
        let x = Math.random() * 256;
        let y = 0;
        ctx.moveTo(x, y);

        while (y < 256) {
            x += (Math.random() - 0.5) * 40;
            y += Math.random() * 30 + 10;
            ctx.lineTo(x, y);
        }
        ctx.stroke();
    }

    const texture = new THREE.CanvasTexture(canvas);
    return new THREE.MeshStandardMaterial({
        map: texture,
        roughness: 0.3,
        metalness: 0.2,
        transparent: true,
        opacity: 1.0
    });
}

const KAI_SKILL_MAT = createKaiSkillMaterial();

function triggerCooldown(btnId, durationSeconds, cdKey) {
    cooldowns[cdKey] = true;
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

    const interval = setInterval(() => {
        timeLeft--;
        if (timeLeft > 0) {
            overlay.textContent = timeLeft;
        } else {
            clearInterval(interval);
            if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
            cooldowns[cdKey] = false;
        }
    }, 1000);
}

function canUseKaiSkill(activeActions, currentCharacter) {
    if (currentCharacter !== 'Kai') return false;
    if (activeActions & 1024) return false;
    return true;
}

function useKaiSpecial(playerGroup, activeActions, currentCharacter) {
    if (!canUseKaiSkill(activeActions, currentCharacter)) return;
    if (cooldowns.SPEC) return;

    triggerCooldown('specBtn', 15, 'SPEC');

    const forwardDir = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), playerGroup.rotation.y);
    const tpDistance = 2.1;

    playerGroup.position.add(forwardDir.multiplyScalar(tpDistance));

    if (typeof applyMapBounds === 'function') {
        const isGroundedState = typeof isGrounded !== 'undefined' ? isGrounded : true;
        applyMapBounds(playerGroup, isGroundedState);
    }
}

function consumeHitDamage() {
    return BASE_DAMAGE;
}

function useKaiAct1(playerGroup, scene, activeActions, currentCharacter) {
    if (!canUseKaiSkill(activeActions, currentCharacter)) return;
    if (cooldowns.ACT1) return;
    triggerCooldown('act1', 22, 'ACT1');

    if (typeof triggerSkillAnimation === 'function') triggerSkillAnimation(playerGroup, 'ACT1');

    const forwardDir = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), playerGroup.rotation.y);
    const spawnPos = playerGroup.position.clone().add(forwardDir.clone().multiplyScalar(1.2));
    spawnPos.y = playerGroup.position.y - 1.2;

    const armGroup = new THREE.Group();

    const armGeo = new THREE.CylinderGeometry(0.18, 0.22, 1.2, 8);
    const armMesh = new THREE.Mesh(armGeo, KAI_SKILL_MAT);
    armMesh.position.y = 0.6;
    armGroup.add(armMesh);

    const fistGeo = new THREE.BoxGeometry(0.45, 0.45, 0.45);
    const fistMesh = new THREE.Mesh(fistGeo, KAI_SKILL_MAT);
    fistMesh.position.y = 1.3;
    armGroup.add(fistMesh);

    armGroup.position.copy(spawnPos);
    armGroup.rotation.y = playerGroup.rotation.y;
    scene.add(armGroup);

    let frame = 0;
    const act1Damage = BASE_DAMAGE * 1.40;
    let hitApplied = false;

    const punchAnim = setInterval(() => {
        frame++;
        armGroup.position.y += 0.22;

        if (!hitApplied) {
            const targets = getKaiDamageTargets();
            for (const target of targets) {
                if (armGroup.position.distanceTo(target.position) < 2.0) {
                    applySkillDamage(act1Damage, target, playerGroup);
                    hitApplied = true;
                    break;
                }
            }
        }

        if (frame >= 10) {
            clearInterval(punchAnim);
            scene.remove(armGroup);
            armGeo.dispose();
            fistGeo.dispose();
        }
    }, 25);
}

function startKaiAct2Charge(activeActions, currentCharacter) {
    if (!canUseKaiSkill(activeActions, currentCharacter)) return;
    if (cooldowns.ACT2) return;
    act2ChargeStartTime = Date.now();
}

function releaseKaiAct2Charge(playerGroup, scene, activeActions, currentCharacter) {
    if (!canUseKaiSkill(activeActions, currentCharacter)) return;
    if (cooldowns.ACT2 || act2ChargeStartTime === 0) return;

    triggerCooldown('act2', 28, 'ACT2');

    const chargeTime = (Date.now() - act2ChargeStartTime) / 1000;
    act2ChargeStartTime = 0;

    let damageMultiplier = 1.0;
    if (chargeTime >= 3) {
        damageMultiplier = 1.40;
    } else if (chargeTime >= 2) {
        damageMultiplier = 1.30;
    } else if (chargeTime >= 1) {
        damageMultiplier = 1.20;
    }

    const finalDamage = BASE_DAMAGE * damageMultiplier;

    if (typeof triggerSkillAnimation === 'function') triggerSkillAnimation(playerGroup, 'ACT2');

    const ballGeo = new THREE.SphereGeometry(0.28 + (damageMultiplier - 1), 16, 16);
    const ball = new THREE.Mesh(ballGeo, KAI_SKILL_MAT);

    const dir = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), playerGroup.rotation.y).normalize();
    ball.position.copy(playerGroup.position).add(new THREE.Vector3(0, 0.8, 0)).add(dir.clone().multiplyScalar(0.6));

    const activeScene = scene || window.scene;
    if (activeScene) activeScene.add(ball);

    window.activeProjectiles.push({
        mesh: ball,
        dir: dir,
        speed: 12,
        damage: finalDamage,
        life: 2.0,
        isExplosive: true,
        explosionRadius: 2.0 + (damageMultiplier * 0.5),
        ownerGroup: playerGroup
    });
}

function useKaiAct2(playerGroup, scene, activeActions, currentCharacter) {
    startKaiAct2Charge(activeActions, currentCharacter);
    setTimeout(() => releaseKaiAct2Charge(playerGroup, scene, activeActions, currentCharacter), 100);
}

function useKaiAct3(playerGroup, scene, activeActions, currentCharacter) {
    if (!canUseKaiSkill(activeActions, currentCharacter)) return;
    if (cooldowns.ACT3) return;
    triggerCooldown('act3', 18, 'ACT3');

    if (typeof triggerSkillAnimation === 'function') triggerSkillAnimation(playerGroup, 'ACT3');

    const activeScene = scene || window.scene;
    if (!activeScene) return;

    const spikeDamage = BASE_DAMAGE * 0.25;
    const offsetDistance = 1.2;

    const rotY = playerGroup.rotation.y;
    const directions = [
        new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY),
        new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY),
        new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY),
        new THREE.Vector3(-1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY)
    ];

    const spikeGeo = new THREE.ConeGeometry(0.25, 1.6, 8);
    const spikesGroup = new THREE.Group();

    directions.forEach((dir) => {
        const spikeMesh = new THREE.Mesh(spikeGeo, KAI_SKILL_MAT);
        const spawnPos = playerGroup.position.clone().add(dir.clone().multiplyScalar(offsetDistance));
        spikeMesh.position.set(spawnPos.x, playerGroup.position.y - 0.8, spawnPos.z);
        spikesGroup.add(spikeMesh);
    });

    activeScene.add(spikesGroup);

    let frame = 0;
    const riseAnim = setInterval(() => {
        frame++;
        spikesGroup.children.forEach(spike => {
            if (spike.position.y < playerGroup.position.y + 0.8) {
                spike.position.y += 0.2;
            }
        });

        if (frame === 4) {
            const targets = getKaiDamageTargets();
            spikesGroup.children.forEach(spike => {
                for (const target of targets) {
                    if (spike.position.distanceTo(target.position) < 1.2) {
                        applySkillDamage(spikeDamage, target, playerGroup);
                    }
                }
            });
        }

        if (frame >= 8) {
            clearInterval(riseAnim);
        }
    }, 25);

    setTimeout(() => {
        activeScene.remove(spikesGroup);
        spikesGroup.children.forEach(child => {
            if (child.geometry) child.geometry.dispose();
        });
        spikeGeo.dispose();
    }, 2000);
}

function useKaiAct4(playerGroup, scene, activeActions, currentCharacter) {
    if (!canUseKaiSkill(activeActions, currentCharacter)) return;
    if (cooldowns.ACT4) return;
    triggerCooldown('act4', 16, 'ACT4');

    if (typeof triggerSkillAnimation === 'function') triggerSkillAnimation(playerGroup, 'ACT4');

    const forwardDir = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), playerGroup.rotation.y);
    const totalDistance = 2.1;
    const steps = 10;
    const stepDistance = totalDistance / steps;
    const dashDamage = Math.round(BASE_DAMAGE * 1.20);

    let currentStep = 0;
    let hitTargets = new Set();

    const dashInterval = setInterval(() => {
        currentStep++;

        playerGroup.position.add(forwardDir.clone().multiplyScalar(stepDistance));

        if (typeof applyMapBounds === 'function') {
            const isGroundedState = typeof isGrounded !== 'undefined' ? isGrounded : true;
            applyMapBounds(playerGroup, isGroundedState);
        }

        const targets = getKaiDamageTargets();
        for (const target of targets) {
            if (!hitTargets.has(target.uuid) && playerGroup.position.distanceTo(target.position) < 1.5) {
                applySkillDamage(dashDamage, target, playerGroup);
                hitTargets.add(target.uuid);
            }
        }

        if (currentStep >= steps) {
            clearInterval(dashInterval);
        }
    }, 15);
}

function createExplosionEffect(position, targetScene, radius = 2.5) {
    const activeScene = targetScene || window.scene;
    if (!activeScene) return;

    const expGeo = new THREE.SphereGeometry(radius * 0.2, 16, 16);
    const expMat = KAI_SKILL_MAT.clone();
    const expMesh = new THREE.Mesh(expGeo, expMat);
    expMesh.position.copy(position);
    activeScene.add(expMesh);

    let scale = 1;
    const expInterval = setInterval(() => {
        scale += 0.3;
        expMesh.scale.set(scale, scale, scale);
        expMat.opacity -= 0.15;

        if (expMat.opacity <= 0) {
            clearInterval(expInterval);
            activeScene.remove(expMesh);
            expGeo.dispose();
            expMat.dispose();
        }
    }, 30);
}

function applySkillDamage(amount, specificTarget = null, attackerGroup = null) {
    const atkPos = attackerGroup
        ? attackerGroup.position
        : (window.playerGroup ? window.playerGroup.position : null);

    if (specificTarget && specificTarget.userData && specificTarget.userData.isRemotePlayer) {
        if (typeof window.receivePlayerDamage === 'function') {
            window.receivePlayerDamage(amount, atkPos, true, false, window.scene, specificTarget, false);
        }
        return;
    }

    if (typeof dummyHealth !== 'undefined' && dummyMesh) {
        dummyHealth -= amount;
        if (typeof addUltiCharge === 'function') addUltiCharge(15);
        if (typeof updateHealthBarVisual === 'function') updateHealthBarVisual();

        dummyMesh.traverse((child) => {
            if (child.isMesh && child.name !== "healthGreen" && child.geometry.type !== "PlaneGeometry") {
                child.material.color.setHex(0xff0000);
            }
        });

        setTimeout(() => {
            if (dummyMesh && dummyHealth > 0) {
                dummyMesh.traverse((child) => {
                    if (child.isMesh && child.name !== "healthGreen" && child.geometry.type !== "PlaneGeometry") {
                        child.material.color.setHex(0x00ff44);
                    }
                });
            }
        }, 150);

        if (dummyHealth <= 0 && typeof cleanDummy === 'function') {
            cleanDummy(window.scene);
            setTimeout(() => { if (typeof spawnDummy === 'function') spawnDummy(window.scene); }, 2000);
        }
    }
}

function updateProjectilesMovement(delta, sceneRef) {
    if (!window.activeProjectiles || window.activeProjectiles.length === 0) return;
    const currentScene = sceneRef || window.scene;
    const targets = getKaiDamageTargets();

    for (let i = window.activeProjectiles.length - 1; i >= 0; i--) {
        const p = window.activeProjectiles[i];
        p.life -= delta;

        p.mesh.position.addScaledVector(p.dir, p.speed * delta);

        let hitTarget = null;
        for (const target of targets) {
            if (p.mesh.position.distanceTo(target.position) < 1.6) {
                hitTarget = target;
                break;
            }
        }

        if (p.isExplosive && (p.life <= 0 || hitTarget)) {
            const expRadius = p.explosionRadius || 2.5;
            createExplosionEffect(p.mesh.position, currentScene, expRadius);

            for (const target of targets) {
                if (p.mesh.position.distanceTo(target.position) < expRadius) {
                    applySkillDamage(p.damage, target, p.ownerGroup);
                }
            }

            if (currentScene) currentScene.remove(p.mesh);
            if (p.mesh.geometry) p.mesh.geometry.dispose();
            window.activeProjectiles.splice(i, 1);
            continue;
        }

        if (!p.isExplosive && hitTarget) {
            applySkillDamage(p.damage, hitTarget, p.ownerGroup);
            if (currentScene) currentScene.remove(p.mesh);
            if (p.mesh.geometry) p.mesh.geometry.dispose();
            window.activeProjectiles.splice(i, 1);
            continue;
        }

        if (p.life <= 0) {
            if (currentScene) currentScene.remove(p.mesh);
            if (p.mesh.geometry) p.mesh.geometry.dispose();
            window.activeProjectiles.splice(i, 1);
        }
    }
}

