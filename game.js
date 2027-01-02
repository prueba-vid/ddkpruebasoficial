// js/game.js

// --- 1. CONFIGURACIÓN THREE.JS Y ESCENA ---
const scene = new THREE.Scene();
window.scene = scene;
scene.background = new THREE.Color(0x14141f);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setSize(window.innerWidth, window.innerHeight);

const MAX_PIXEL_RATIO = 1.9;
renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
document.body.appendChild(renderer.domElement);

window.applyResolutionSettings = (scale) => {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO) * scale);
};

scene.add(new THREE.AmbientLight(0xffffff, 0.35));

// --- LLAMADA AL MAPA DESDE map.js ---
const { map, grid, dirLight } = createMap(scene);

// Colecciones para iteración rápida
const activeNameTags = new Set();
const activeDummies = new Set();

// Matrices y objetos reutilizables para optimización de cálculos
const projScreenMatrix = new THREE.Matrix4();
const frustum = new THREE.Frustum();
const headPos = new THREE.Vector3();
const forwardVec = new THREE.Vector3();
const rightVec = new THREE.Vector3();
const lookTarget = new THREE.Vector3();
const dummyBox = new THREE.Box3();
const dummyMin = new THREE.Vector3();
const dummyMax = new THREE.Vector3();

function disposeGroup(group) {
    if (!group) return;
    group.traverse(child => {
        if (child.isMesh || child.isSprite) {
            if (child.name === "nameTagSprite") activeNameTags.delete(child);
            if (child.isDummy || child.name === "dummy") activeDummies.delete(child);

            if (child.geometry) child.geometry.dispose();
            if (child.material) {
                const materials = Array.isArray(child.material) ? child.material : [child.material];
                materials.forEach(mat => {
                    ['map', 'lightMap', 'bumpMap', 'normalMap', 'specularMap', 'envMap', 'alphaMap', 'aoMap', 'displacementMap', 'emissiveMap', 'gradientMap', 'metalnessMap', 'roughnessMap'].forEach(texKey => {
                        if (mat[texKey]) mat[texKey].dispose();
                    });
                    mat.dispose();
                });
            }
        }
    });
}

function initLocalPlayerMeta(group) {
    if (!group) return;
    const maxHp = typeof PLAYER_MAX_HEALTH !== 'undefined' ? PLAYER_MAX_HEALTH : 600;
    group.userData.isPlayer = true;
    group.userData.isLocalPlayer = true;
    group.userData.isRemotePlayer = false;
    group.userData.isDown = false;
    group.userData.maxHealth = maxHp;
    if (typeof group.userData.health !== 'number') {
        group.userData.health = maxHp;
    }
    if (typeof initPlayerParts === 'function') {
        initPlayerParts(group);
    }
    if (typeof window.updatePlayerHUDHealth === 'function') {
        window.updatePlayerHUDHealth(group.userData.health, maxHp);
    }
}

// --- 2. JUGADOR Y SISTEMA DE PERSONAJES ---
let playerData = window.loadPlayerSkin();
let { playerGroup, torso, leftArm, rightArm } = playerData;
window.playerGroup = playerGroup;
initLocalPlayerMeta(playerGroup);
scene.add(playerGroup);

function resetCharacterState() {
    if (typeof window.resetCharacterStateCustom === 'function') {
        window.resetCharacterStateCustom(scene, playerGroup);
    }

    if (playerGroup) {
        const maxHp = typeof PLAYER_MAX_HEALTH !== 'undefined' ? PLAYER_MAX_HEALTH : 600;
        playerGroup.userData.health = maxHp;
        playerGroup.userData.maxHealth = maxHp;
        playerGroup.userData.isDown = false;
        playerGroup.userData.isLocalPlayer = true;
        playerGroup.userData.isRemotePlayer = false;
        if (typeof window.updatePlayerHUDHealth === 'function') {
            window.updatePlayerHUDHealth(maxHp, maxHp);
        }
    }

    if (typeof teleportPlayer === 'function' && playerGroup) {
        const physState = teleportPlayer(playerGroup, 0, 1, 0);
        window.velocityY = physState.velocityY;
        window.isGrounded = physState.isGrounded;
    } else if (playerGroup) {
        playerGroup.position.set(0, 1, 0);
        playerGroup.rotation.set(0, 0, 0);
        window.velocityY = 0;
        window.isGrounded = false;
    }

    if (playerGroup && typeof window.updatePlayerShadowRadius === 'function') {
        window.updatePlayerShadowRadius(playerGroup.position, true);
    }

    window.canDash = true;
    window.isDashing = false;

    if (window.Cooldowns?.intervals) {
        Object.keys(window.Cooldowns.intervals).forEach(id => {
            clearInterval(window.Cooldowns.intervals[id]);
            delete window.Cooldowns.intervals[id];
            const el = typeof $ === 'function' ? $(id) : document.getElementById(id);
            if (el) {
                el.style.display = 'none';
                el.textContent = '';
            }
        });
    }

    if (window.touchState) {
        window.touchState.inputX = 0;
        window.touchState.inputY = 0;
    }
}
window.resetCharacterState = resetCharacterState;

if (typeof setupShadows === 'function') {
    setupShadows(renderer, dirLight, map, playerGroup, scene);
}
if (typeof setupShadowsPlus === 'function') {
    setupShadowsPlus(renderer, dirLight, map, playerGroup, scene);
}

window.changeCharacter = function(skinName) {
    if (skinName) localStorage.setItem('selectedSkin', skinName);

    if (playerGroup) {
        scene.remove(playerGroup);
        disposeGroup(playerGroup);
    }

    playerData = window.loadPlayerSkin();
    playerGroup = playerData.playerGroup;
    window.playerGroup = playerGroup;
    initLocalPlayerMeta(playerGroup);

    playerGroup.position.set(0, 1, 0);
    scene.add(playerGroup);

    if (window.GameConfig?.shadowsPlusEnabled && typeof window.applyShadowsPlusSettings === 'function') {
        window.applyShadowsPlusSettings(true);
    } else if (typeof window.applyShadowsToGroup === 'function') {
        window.applyShadowsToGroup(playerGroup);
    } else {
        const shadowsEnabled = !!(window.GameConfig && window.GameConfig.shadowsEnabled);
        playerGroup.traverse(c => {
            if (c.isMesh) {
                c.castShadow = shadowsEnabled;
                c.receiveShadow = shadowsEnabled;
            }
        });
    }

    if (typeof window.updatePlayerShadowRadius === 'function') {
        window.updatePlayerShadowRadius(playerGroup.position, true);
    }

    renderer.shadowMap.needsUpdate = true;

    if (typeof NameTagSystem !== 'undefined') {
        const currentName = window.playerUsername || "Jugador";
        NameTagSystem.attachToPlayer(playerGroup, currentName, 2.2);
    }

    registerSceneElements();
    resetCharacterState();

    if (window.Network && window.Network.isConnected && typeof window.setupNetworkCallbacks === 'function') {
        window.setupNetworkCallbacks();
    }
};

window.addEventListener('skinChanged', () => {
    const currentSavedSkin = localStorage.getItem('selectedSkin') || 'clasica';
    window.changeCharacter(currentSavedSkin);
});

if (typeof NameTagSystem !== 'undefined') {
    const currentName = window.playerUsername || "Jugador";
    NameTagSystem.attachToPlayer(playerGroup, currentName, 2.2);
}

function registerSceneElements() {
    activeNameTags.clear();
    activeDummies.clear();
    scene.traverse(obj => {
        if (obj.name === "nameTagSprite") activeNameTags.add(obj);
        if (obj.isDummy || obj.userData?.isDummy || obj.name === "Dummy" || obj.name === "dummy") activeDummies.add(obj);
    });
}

window.updateNameTagsVisibility = () => {
    const mode = window.GameConfig?.nameTagVisibility ?? 0;
    const myNameTag = playerGroup ? playerGroup.getObjectByName("nameTagSprite") : null;
    if (myNameTag) myNameTag.visible = !(mode === 1 || mode === 2);

    activeNameTags.forEach(obj => {
        if (obj !== myNameTag) {
            obj.visible = !(mode === 2 || mode === 3);
        }
    });
};

const defaultArmPosLeft = new THREE.Vector3(-0.27, 0.2, 0);
const defaultArmPosRight = new THREE.Vector3(0.27, 0.2, 0);
const tempArmPosLeft = new THREE.Vector3(-0.1, 0.26, 0.2);
const tempArmPosRight = new THREE.Vector3(0.1, 0.26, 0.2);

if (typeof spawnDummy === 'function') {
    spawnDummy(scene);
    registerSceneElements();
}

let camDistance = window.GameConfig?.camDistance || 4.5;
window.updateCameraDistance = dist => { camDistance = dist; };

let frameCount = 0;
let lastFpsUpdate = performance.now();
let lastRenderTime = performance.now();
let memoryCleanupTimer = 0;

window.combatState = { canHit: true, HIT_COOLDOWN: 250 };

function updateExternalSystems(delta) {
    if (typeof updateDummyRegen === 'function') updateDummyRegen(delta);
    if (typeof updateDummyBounds === 'function') updateDummyBounds();
    if (typeof checkDummyCollision === 'function' && playerGroup) checkDummyCollision(playerGroup);
    if (typeof window.processContinuousSkills === 'function') window.processContinuousSkills(delta, scene);
    if (typeof updateProjectilesMovement === 'function') updateProjectilesMovement(delta, scene);
    if (typeof updatePlayerRegen === 'function') updatePlayerRegen(delta);
}

function animate() {
    requestAnimationFrame(animate);

    if (typeof window.broadcastLocalTransform === 'function' && window.playerGroup) {
        window.broadcastLocalTransform(window.playerGroup);
    }

    if (!window.isGameStarted) {
        lastRenderTime = performance.now();
        renderer.render(scene, camera);
        return;
    }

    const now = performance.now();
    if (window.GameConfig?.limitFPS && (now - lastRenderTime < (1000 / window.GameConfig.targetFPS) - 1)) return;
    const delta = Math.min((now - lastRenderTime) / 1000, 0.1);
    lastRenderTime = now;
    frameCount++;

    if (now - lastFpsUpdate >= 500) {
        if (window.GameConfig?.showFPS && typeof DOM !== 'undefined' && DOM.fpsCounter) {
            DOM.fpsCounter.textContent = `FPS: ${Math.round((frameCount * 1000) / (now - lastFpsUpdate))}`;
        }
        frameCount = 0;
        lastFpsUpdate = now;
    }

    memoryCleanupTimer += delta;
    if (memoryCleanupTimer > 10) {
        renderer.info.reset();
        memoryCleanupTimer = 0;
    }

    updateExternalSystems(delta);

    if (typeof window.updateRemotePlayersInterpolation === 'function') {
        window.updateRemotePlayersInterpolation(delta);
    }

    const isBlocking = typeof ACTIONS !== 'undefined' && !!(window.activeActions & ACTIONS.BLOQUEAR);
    const isMoving = typeof ACTIONS !== 'undefined' && !!(window.activeActions & ACTIONS.JOYSTICK);

    if (typeof window.updatePlayerMovement === 'function') {
        window.updatePlayerMovement(delta, isMoving, isBlocking);
    }

    if (playerGroup && typeof window.updatePlayerShadowRadius === 'function') {
        window.updatePlayerShadowRadius(playerGroup.position);
    }

    const lerpSpeed = delta * 15;
    const currentLeftArm = playerGroup?.userData?.parts?.leftArm || leftArm;
    const currentRightArm = playerGroup?.userData?.parts?.rightArm || rightArm;
    if (currentLeftArm && currentRightArm) {
        currentLeftArm.position.lerp(isBlocking ? tempArmPosLeft : defaultArmPosLeft, lerpSpeed);
        currentRightArm.position.lerp(isBlocking ? tempArmPosRight : defaultArmPosRight, lerpSpeed);
    }

    const rawTheta = window.touchState && Number.isFinite(window.touchState.camTheta) ? window.touchState.camTheta : 0;
    const rawPhi = window.touchState && Number.isFinite(window.touchState.camPhi) ? window.touchState.camPhi : Math.PI * 0.42;
    const camThetaVal = rawTheta;
    const camPhiVal = Math.max(0.18, Math.min(Math.PI - 0.18, rawPhi === 0 ? Math.PI * 0.42 : rawPhi));

    const targetGroup = window.playerGroup || playerGroup;
    headPos.set(targetGroup.position.x, targetGroup.position.y + 1.25, targetGroup.position.z);

    const sinPhi = Math.sin(camPhiVal);
    const cosPhi = Math.cos(camPhiVal);
    const sinTheta = Math.sin(camThetaVal);
    const cosTheta = Math.cos(camThetaVal);

    forwardVec.set(-sinPhi * sinTheta, -cosPhi, -sinPhi * cosTheta).normalize();
    rightVec.set(cosTheta, 0, -sinTheta).normalize();

    lookTarget.copy(headPos).addScaledVector(rightVec, 0.42);
    camera.position.copy(lookTarget).addScaledVector(forwardVec, -camDistance);

    if (camera.position.y < 0.4) camera.position.y = 0.4;
    camera.lookAt(lookTarget);

    if (typeof updatePlayerHealthBarRotation === 'function') {
        updatePlayerHealthBarRotation(camera);
    }

    if (typeof healthBarMesh !== 'undefined' && healthBarMesh) {
        healthBarMesh.quaternion.copy(camera.quaternion);
    }

    activeNameTags.forEach(obj => {
        if (obj.visible) {
            obj.quaternion.copy(camera.quaternion);
        }
    });

    if (window.RemotePlayers && typeof window.RemotePlayers === 'object') {
        Object.values(window.RemotePlayers).forEach((rem) => {
            if (rem) {
                rem.visible = true;
                rem.traverse(c => {
                    if (c.name === "nameTagSprite") c.quaternion.copy(camera.quaternion);
                });
            }
        });
    }

    camera.updateMatrixWorld();
    projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projScreenMatrix);

    activeDummies.forEach(obj => {
        const dPos = obj.position;
        dummyMin.set(dPos.x - 0.4, dPos.y, dPos.z - 0.4);
        dummyMax.set(dPos.x + 0.4, dPos.y + 1.8, dPos.z + 0.4);
        dummyBox.set(dummyMin, dummyMax);
        obj.visible = frustum.intersectsBox(dummyBox);
    });

    renderer.render(scene, camera);
}

const onResize = () => {
    if (typeof DOM !== 'undefined' && DOM.warn) {
        DOM.warn.style.display = window.innerWidth < window.innerHeight ? 'flex' : 'none';
    }
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO) * (window.GameConfig?.resolutionScale || 1.0));
};

window.addEventListener('resize', onResize);
onResize();
registerSceneElements();
animate();

