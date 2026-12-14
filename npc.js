// --- LÓGICA DEL NPC (DUMMY) AUTÓNOMO OPTIMIZADA CON SINCRONIZACIÓN P2P ---

let currentScene = null;
let dummyMesh = null;
let dummyHealth = 600;
const DUMMY_MAX_HEALTH = 600;
let healthBarMesh = null;
let hpGreenMesh = null;
let playerWasOnDummy = false;

let dummyVelocityY = 0;
let dummyIsGrounded = true;

let lastDamageTime = 0;
const REGEN_DELAY = 15000;
const REGEN_RATE = 20;

let isKnockbacking = false;
let knockbackStartPos = new THREE.Vector3();
let knockbackTargetPos = new THREE.Vector3();
let knockbackStartTime = 0;
let knockbackDuration = 0;
let knockbackOnComplete = null;

const vecScratch = new THREE.Vector3();
const MAP_LIMITS_DEFAULT = { minX: -38.5, maxX: 38.5, minZ: -38.5, maxZ: 38.5 };

const sharedGreenMaterial = new THREE.MeshStandardMaterial({ color: 0x00ff44, roughness: 0.6 });
const redDamageColor = new THREE.Color(0xff0000);
const originalGreenColor = new THREE.Color(0x00ff44);
const barBgMaterial = new THREE.MeshBasicMaterial({ color: 0x333333, side: THREE.DoubleSide });
const barHpMaterial = new THREE.MeshBasicMaterial({ color: 0x00ff00, side: THREE.DoubleSide });

const barBgGeo = new THREE.PlaneGeometry(0.8, 0.1);
const barHpGeo = new THREE.PlaneGeometry(0.8, 0.1);
barHpGeo.translate(0.4, 0, 0);

let damageTimeoutId = null;
let ragdollDelayTimeoutId = null;
let ragdollRecoverTimeoutId = null;
let respawnTimeoutId = null;
let lastBroadcastHealth = null;

function pushNpcStateToNetwork(force = false) {
    if (typeof window.broadcastNpcState !== "function") return;
    if (!window.Network || !window.Network.isConnected) return;

    const isDead = !dummyMesh || dummyHealth <= 0;
    window.broadcastNpcState({
        force,
        x: dummyMesh ? dummyMesh.position.x : 0,
        y: dummyMesh ? dummyMesh.position.y : 0,
        z: dummyMesh ? dummyMesh.position.z : 0,
        rotY: dummyMesh ? dummyMesh.rotation.y : 0,
        health: dummyHealth,
        maxHealth: DUMMY_MAX_HEALTH,
        isDown: Boolean(dummyMesh && dummyMesh.userData && dummyMesh.userData.isDown),
        isDead
    });
}

window.getLocalNpcSnapshot = function() {
    const isDead = !dummyMesh || dummyHealth <= 0;
    return {
        x: dummyMesh ? dummyMesh.position.x : 0,
        y: dummyMesh ? dummyMesh.position.y : 0,
        z: dummyMesh ? dummyMesh.position.z : 0,
        rotY: dummyMesh ? dummyMesh.rotation.y : 0,
        health: dummyHealth,
        maxHealth: DUMMY_MAX_HEALTH,
        isDown: Boolean(dummyMesh && dummyMesh.userData && dummyMesh.userData.isDown),
        isDead
    };
};

function getActiveMapLimits() {
    if (typeof window !== 'undefined' && window.MAP_LIMITS) {
        return window.MAP_LIMITS;
    }
    if (typeof MAP_LIMITS !== 'undefined') {
        return MAP_LIMITS;
    }
    return MAP_LIMITS_DEFAULT;
}

function getDummyGravity() {
    if (typeof window !== 'undefined' && typeof window.gravity === 'number' && Number.isFinite(window.gravity)) {
        return window.gravity;
    }
    return -32.4;
}

function getDummyGroundY(x, z, currentY) {
    let groundY = 0;
    const radius = dummyMesh && dummyMesh.userData.isDown ? 0.45 : 0.55;

    if (typeof window !== 'undefined' && Array.isArray(window.mapColliders)) {
        for (let i = 0; i < window.mapColliders.length; i++) {
            const box = window.mapColliders[i];
            if (!box || !box.min || !box.max) continue;

            const withinX = x + radius > box.min.x && x - radius < box.max.x;
            const withinZ = z + radius > box.min.z && z - radius < box.max.z;

            if (withinX && withinZ && currentY >= box.max.y - 0.15 && box.max.y > groundY) {
                groundY = box.max.y;
            }
        }
    }

    return groundY;
}

function createHealthBar() {
    const group = new THREE.Group();

    const bgMesh = new THREE.Mesh(barBgGeo, barBgMaterial);
    group.add(bgMesh);

    hpGreenMesh = new THREE.Mesh(barHpGeo, barHpMaterial.clone());
    hpGreenMesh.position.x = -0.4;
    hpGreenMesh.name = "healthGreen";
    group.add(hpGreenMesh);

    group.position.set(0, 1.6, 0);
    return group;
}

function updateHealthBarVisual() {
    if (!dummyMesh || !hpGreenMesh) return;
    const pct = Math.max(0, Math.min(1, dummyHealth / DUMMY_MAX_HEALTH));
    hpGreenMesh.scale.x = pct;

    if (pct < 0.35) {
        hpGreenMesh.material.color.setHex(0xff0000);
    } else {
        hpGreenMesh.material.color.setHex(0x00ff00);
    }
}

function updateHealthBarRotation(camera) {
    if (healthBarMesh && camera) {
        healthBarMesh.lookAt(camera.position);
    }
}

function clampToMapBounds(position) {
    if (!position) return;
    const limits = getActiveMapLimits();
    position.x = Math.max(limits.minX, Math.min(limits.maxX, position.x));
    position.z = Math.max(limits.minZ, Math.min(limits.maxZ, position.z));
}

function updateDummyBounds() {
    if (dummyMesh) {
        clampToMapBounds(dummyMesh.position);
    }
}

function applyKnockback(directionVector, totalDistance = 0.5, durationMs = 100, onComplete = null, upwardImpulse = 0) {
    if (!dummyMesh || !directionVector) return;

    knockbackStartPos.copy(dummyMesh.position);
    knockbackTargetPos.copy(dummyMesh.position).addScaledVector(directionVector, totalDistance);
    clampToMapBounds(knockbackTargetPos);

    if (upwardImpulse > 0) {
        dummyVelocityY = upwardImpulse;
        dummyIsGrounded = false;
    }

    knockbackStartTime = performance.now();
    knockbackDuration = Math.max(16, durationMs);
    knockbackOnComplete = typeof onComplete === 'function' ? onComplete : null;
    isKnockbacking = true;
}

function applyRagdoll(targetEntity, pushDirection, delayMs = 200) {
    const target = targetEntity || dummyMesh;
    if (!target || target.userData.isDown || dummyHealth <= 0) return;

    target.userData.isDown = true;
    const dirX = pushDirection && Number.isFinite(pushDirection.x) ? pushDirection.x : 0;
    const dirZ = pushDirection && Number.isFinite(pushDirection.z) ? pushDirection.z : 1;

    if (ragdollDelayTimeoutId) clearTimeout(ragdollDelayTimeoutId);
    ragdollDelayTimeoutId = setTimeout(() => {
        ragdollDelayTimeoutId = null;
        if (!target || !dummyMesh || target !== dummyMesh || dummyHealth <= 0) return;

        const angle = Math.atan2(dirX, dirZ);
        const floorY = getDummyGroundY(target.position.x, target.position.z, target.position.y);

        target.rotation.set(0, 0, 0);
        target.rotation.y = angle;
        target.rotateX(-Math.PI / 2);
        target.position.y = Math.max(target.position.y, floorY + 0.15);
        dummyIsGrounded = false;

        if (healthBarMesh) healthBarMesh.visible = false;

        if (typeof window.broadcastNpcRagdoll === "function") {
            window.broadcastNpcRagdoll({
                pos: { x: target.position.x, y: target.position.y, z: target.position.z },
                dir: { x: dirX, z: dirZ },
                isDown: true,
                durationMs: 1000
            });
        }
        pushNpcStateToNetwork(true);

        if (ragdollRecoverTimeoutId) clearTimeout(ragdollRecoverTimeoutId);
        ragdollRecoverTimeoutId = setTimeout(() => {
            ragdollRecoverTimeoutId = null;
            if (target && dummyMesh && target === dummyMesh && dummyHealth > 0) {
                const currentFloorY = getDummyGroundY(target.position.x, target.position.z, target.position.y);
                target.rotation.set(0, angle, 0);
                target.position.y = currentFloorY;
                dummyVelocityY = 0;
                dummyIsGrounded = true;
                target.userData.isDown = false;
                if (healthBarMesh) healthBarMesh.visible = true;

                if (typeof window.broadcastNpcRagdoll === "function") {
                    window.broadcastNpcRagdoll({
                        pos: { x: target.position.x, y: target.position.y, z: target.position.z },
                        dir: { x: dirX, z: dirZ },
                        isDown: false,
                        durationMs: 0
                    });
                }
                pushNpcStateToNetwork(true);
            }
        }, 1000);
    }, Math.max(0, delayMs));
}

function spawnDummy(scene) {
    if (scene) currentScene = scene;

    cleanDummy();

    if (!currentScene) return;

    dummyMesh = new THREE.Group();

    const addDummyPart = (geoArgs, x, y, z) => {
        const geo = new THREE.BoxGeometry(...geoArgs);
        const mesh = new THREE.Mesh(geo, sharedGreenMaterial);
        mesh.position.set(x, y, z);
        dummyMesh.add(mesh);
    };

    addDummyPart([0.16, 0.5, 0.16], -0.16, 0.25, 0);
    addDummyPart([0.16, 0.5, 0.16], 0.16, 0.25, 0);
    addDummyPart([0.48, 0.6, 0.24], 0, 0.8, 0);
    addDummyPart([0.12, 0.55, 0.12], -0.32, 0.77, 0);
    addDummyPart([0.12, 0.55, 0.12], 0.32, 0.77, 0);

    const headGeo = new THREE.SphereGeometry(0.2, 16, 16);
    const head = new THREE.Mesh(headGeo, sharedGreenMaterial);
    head.position.set(0, 1.22, 0);
    dummyMesh.add(head);

    healthBarMesh = createHealthBar();
    dummyMesh.add(healthBarMesh);

    dummyMesh.position.set(0, 0, 0);
    clampToMapBounds(dummyMesh.position);
    dummyMesh.position.y = getDummyGroundY(dummyMesh.position.x, dummyMesh.position.z, dummyMesh.position.y);

    dummyVelocityY = 0;
    dummyIsGrounded = true;

    dummyMesh.name = "Dummy";
    dummyMesh.userData.isDummy = true;
    dummyMesh.userData.isDown = false;

    currentScene.add(dummyMesh);

    dummyHealth = DUMMY_MAX_HEALTH;
    lastBroadcastHealth = dummyHealth;
    lastDamageTime = performance.now();
    playerWasOnDummy = false;
    sharedGreenMaterial.color.copy(originalGreenColor);
    updateHealthBarVisual();

    if (typeof window.broadcastNpcRespawn === "function") {
        window.broadcastNpcRespawn({
            x: dummyMesh.position.x,
            y: dummyMesh.position.y,
            z: dummyMesh.position.z,
            health: dummyHealth,
            maxHealth: DUMMY_MAX_HEALTH
        });
    }
    pushNpcStateToNetwork(true);
}

function cleanDummy(scene = null) {
    const targetScene = scene || currentScene;

    if (damageTimeoutId) { clearTimeout(damageTimeoutId); damageTimeoutId = null; }
    if (ragdollDelayTimeoutId) { clearTimeout(ragdollDelayTimeoutId); ragdollDelayTimeoutId = null; }
    if (ragdollRecoverTimeoutId) { clearTimeout(ragdollRecoverTimeoutId); ragdollRecoverTimeoutId = null; }
    if (respawnTimeoutId) { clearTimeout(respawnTimeoutId); respawnTimeoutId = null; }

    if (dummyMesh) {
        if (dummyMesh.parent) {
            dummyMesh.parent.remove(dummyMesh);
        } else if (targetScene) {
            targetScene.remove(dummyMesh);
        }

        dummyMesh.traverse((child) => {
            if (child.isMesh) {
                if (child.geometry && child.geometry !== barBgGeo && child.geometry !== barHpGeo) {
                    child.geometry.dispose();
                }
                if (child.name === "healthGreen" && child.material) {
                    child.material.dispose();
                }
            }
        });

        hpGreenMesh = null;
        dummyMesh = null;
        healthBarMesh = null;
        isKnockbacking = false;
        knockbackOnComplete = null;
        playerWasOnDummy = false;
        dummyVelocityY = 0;
        dummyIsGrounded = true;
    }

    sharedGreenMaterial.color.copy(originalGreenColor);
}

function receiveDamage(amount, attackerPosition, isPhysicalHit = true, isFinisher = false, scene = null) {
    if (scene) currentScene = scene;
    if (!dummyMesh || dummyHealth <= 0) return;

    if (dummyMesh.userData.isDown && isPhysicalHit) {
        return;
    }

    const safeAmount = Number.isFinite(amount) && amount > 0 ? amount : 0;
    dummyHealth = Math.max(0, dummyHealth - safeAmount);
    lastDamageTime = performance.now();

    if (typeof addUltiCharge === 'function') addUltiCharge(20);

    if (isPhysicalHit && attackerPosition) {
        vecScratch.subVectors(dummyMesh.position, attackerPosition);
        vecScratch.y = 0;

        if (vecScratch.lengthSq() > 0.00001) {
            vecScratch.normalize();
        } else {
            vecScratch.set(0, 0, 1);
        }

        if (isFinisher) {
            applyKnockback(vecScratch, 2.0, 200, null, 4.5);
            applyRagdoll(dummyMesh, vecScratch, 200);
        } else {
            applyKnockback(vecScratch, 0.45, 110, null, 0);
        }
    }

    updateHealthBarVisual();

    if (dummyHealth <= 0) {
        cleanDummy();
        if (typeof window.broadcastNpcDeath === "function") {
            window.broadcastNpcDeath(2000);
        }
        pushNpcStateToNetwork(true);

        respawnTimeoutId = setTimeout(() => {
            respawnTimeoutId = null;
            if (currentScene) spawnDummy(currentScene);
        }, 2000);
        return;
    }

    pushNpcStateToNetwork(true);

    sharedGreenMaterial.color.copy(redDamageColor);

    if (damageTimeoutId) clearTimeout(damageTimeoutId);
    damageTimeoutId = setTimeout(() => {
        damageTimeoutId = null;
        if (dummyMesh && dummyHealth > 0) {
            sharedGreenMaterial.color.copy(originalGreenColor);
        }
    }, 150);
}

function updateDummyGravity(dt) {
    if (!dummyMesh) return;

    const restOffsetY = dummyMesh.userData.isDown ? 0.15 : 0;
    const groundY = getDummyGroundY(dummyMesh.position.x, dummyMesh.position.z, dummyMesh.position.y) + restOffsetY;

    if (dummyMesh.position.y > groundY + 0.001) {
        dummyIsGrounded = false;
    }

    if (!dummyIsGrounded) {
        dummyVelocityY += getDummyGravity() * dt;
        dummyMesh.position.y += dummyVelocityY * dt;
    }

    if (dummyMesh.position.y <= groundY) {
        dummyMesh.position.y = groundY;
        dummyVelocityY = 0;
        dummyIsGrounded = true;
    }
}

function updateDummyRegen(deltaTime) {
    const dt = Number.isFinite(deltaTime) && deltaTime > 0 ? Math.min(deltaTime, 0.05) : 0;
    let stateChanged = false;

    if (isKnockbacking && dummyMesh) {
        const elapsed = performance.now() - knockbackStartTime;
        const progress = Math.min(elapsed / knockbackDuration, 1);

        const prevY = dummyMesh.position.y;
        dummyMesh.position.lerpVectors(knockbackStartPos, knockbackTargetPos, progress);
        dummyMesh.position.y = prevY;
        clampToMapBounds(dummyMesh.position);
        stateChanged = true;

        if (progress >= 1) {
            isKnockbacking = false;
            if (typeof knockbackOnComplete === 'function') {
                const cb = knockbackOnComplete;
                knockbackOnComplete = null;
                cb();
            }
            pushNpcStateToNetwork(true);
        }
    }

    if (dt > 0 && dummyMesh) {
        const prevY = dummyMesh.position.y;
        updateDummyGravity(dt);
        if (Math.abs(dummyMesh.position.y - prevY) > 0.001) {
            stateChanged = true;
        }
    }

    if (dummyMesh && dummyHealth > 0 && dummyHealth < DUMMY_MAX_HEALTH && dt > 0) {
        const currentTime = performance.now();
        if (currentTime - lastDamageTime >= REGEN_DELAY) {
            dummyHealth = Math.min(DUMMY_MAX_HEALTH, dummyHealth + REGEN_RATE * dt);
            updateHealthBarVisual();
            if (lastBroadcastHealth === null || Math.abs(dummyHealth - lastBroadcastHealth) >= 5 || dummyHealth >= DUMMY_MAX_HEALTH) {
                lastBroadcastHealth = dummyHealth;
                stateChanged = true;
            }
        }
    }

    if (stateChanged) {
        pushNpcStateToNetwork(false);
    }
}

function checkDummyCollision(playerGroup) {
    if (!dummyMesh || !playerGroup) {
        playerWasOnDummy = false;
        return;
    }

    const playerRadius = 0.4;
    const dummyRadius = dummyMesh.userData.isDown ? 0.45 : 0.55;
    const minDistance = playerRadius + dummyRadius;

    const dx = playerGroup.position.x - dummyMesh.position.x;
    const dz = playerGroup.position.z - dummyMesh.position.z;
    const distanceXZSquared = dx * dx + dz * dz;

    if (distanceXZSquared < minDistance * minDistance) {
        const distanceXZ = Math.sqrt(distanceXZSquared);
        const dummyTopY = dummyMesh.userData.isDown ? 0.35 : 1.42;
        const surfaceY = dummyMesh.position.y + dummyTopY;

        if (playerGroup.position.y >= surfaceY - 0.25 && (!window.velocityY || window.velocityY <= 0)) {
            playerGroup.position.y = surfaceY;
            if (typeof window.velocityY !== 'undefined') window.velocityY = 0;
            if (typeof window.isGrounded !== 'undefined') window.isGrounded = true;
            playerWasOnDummy = true;
            return;
        }

        playerWasOnDummy = false;

        if (distanceXZ > 0.0001) {
            const overlap = minDistance - distanceXZ;
            playerGroup.position.x += (dx / distanceXZ) * overlap;
            playerGroup.position.z += (dz / distanceXZ) * overlap;
        } else {
            playerGroup.position.x += minDistance;
        }

        clampToMapBounds(playerGroup.position);
        clampToMapBounds(dummyMesh.position);
    } else if (playerWasOnDummy) {
        playerWasOnDummy = false;
        if (playerGroup.position.y > 0.05 && typeof window.isGrounded !== 'undefined') {
            window.isGrounded = false;
        }
    }
}

