// js/playercontrol.js

let isBackDashing = false;
let backDashHitDone = false;
let isAirDashAscent = false;
let isDiveAttacking = false;
let diveHitDone = false;

const AIR_DASH_UP_FORCE = 12.0;
const DIVE_DOWN_VELOCITY = -24.0;
const DIVE_FORWARD_SPEED = 18.0;

const hitAdvanceState = {
    active: false,
    dirX: 0,
    dirZ: 0,
    remaining: 0,
    duration: 0.16,
    elapsed: 0
};

function clearHitAdvance() {
    hitAdvanceState.active = false;
    hitAdvanceState.dirX = 0;
    hitAdvanceState.dirZ = 0;
    hitAdvanceState.remaining = 0;
    hitAdvanceState.elapsed = 0;
}

window.queueHitAdvance = function(playerGroup, forwardVec, distance = 0.78, duration = 0.16) {
    const activeGroup = playerGroup || getActivePlayerGroup();
    if (!activeGroup) return;

    const actBits = window.ACTIONS || {};
    const activeAct = window.activeActions || 0;
    const isBlockingNow = Boolean(
        (actBits.BLOQUEAR && (activeAct & actBits.BLOQUEAR)) ||
        activeGroup.userData?.isBlocking
    );

    if (isBlockingNow || isPlayerLocked(activeGroup)) {
        clearHitAdvance();
        return;
    }

    let dx = 0;
    let dz = 0;
    if (forwardVec && typeof forwardVec.x === "number" && typeof forwardVec.z === "number") {
        const len = Math.hypot(forwardVec.x, forwardVec.z);
        if (len > 0.0001) {
            dx = forwardVec.x / len;
            dz = forwardVec.z / len;
        }
    }
    if (dx === 0 && dz === 0) {
        dx = Math.sin(activeGroup.rotation.y);
        dz = Math.cos(activeGroup.rotation.y);
    }

    hitAdvanceState.active = true;
    hitAdvanceState.dirX = dx;
    hitAdvanceState.dirZ = dz;
    hitAdvanceState.remaining = Math.max(0, distance);
    hitAdvanceState.duration = Math.max(0.05, duration);
    hitAdvanceState.elapsed = 0;
};

function resetAirDiveState() {
    isAirDashAscent = false;
    isDiveAttacking = false;
    diveHitDone = false;
}

function getForwardDirectionFromCamera() {
    const camThetaVal = (window.touchState && typeof window.touchState.camTheta === 'number')
        ? window.touchState.camTheta
        : 0;
    const forwardAngle = camThetaVal + Math.PI;
    return new THREE.Vector3(Math.sin(forwardAngle), 0, Math.cos(forwardAngle)).normalize();
}

function getActivePlayerGroup() {
    if (typeof window.playerGroup !== 'undefined' && window.playerGroup) return window.playerGroup;
    if (typeof playerGroup !== 'undefined' && playerGroup) return playerGroup;
    return null;
}

function isPlayerLocked(group = null) {
    const activeGroup = group || getActivePlayerGroup();
    if (!activeGroup) return false;
    if (activeGroup.userData && (activeGroup.userData.isDown || activeGroup.userData.isRagdoll)) return true;
    if (typeof window.isPlayerStunned === 'function' && window.isPlayerStunned(activeGroup)) return true;
    if (activeGroup.userData && activeGroup.userData.stunUntil && performance.now() < activeGroup.userData.stunUntil) return true;
    return false;
}

function executePlayerAttack() {
    const activeGroup = getActivePlayerGroup();
    if (!activeGroup || isPlayerLocked(activeGroup)) return;

    activeGroup.userData.isLocalPlayer = true;

    if (typeof triggerAttack === 'function') {
        triggerAttack(activeGroup, scene, map, grid, combatState);
    } else if (typeof checkHitArea === 'function') {
        checkHitArea(activeGroup, scene, map, grid, 1.3, 80, false);
    }

    if (typeof window.spawnAttackHitbox === 'function') {
        window.spawnAttackHitbox(activeGroup.position, activeGroup.rotation.y, 1.8, 1.5, 2.0, 250);
    }
}

function handleHitInput() {
    const activeGroup = getActivePlayerGroup();
    if (!activeGroup || isPlayerLocked(activeGroup)) return;

    if (!window.isGrounded && (isAirDashAscent || isDashing) && !isDiveAttacking) {
        isDashing = false;
        isBackDashing = false;
        backDashHitDone = false;
        isAirDashAscent = false;
        isDiveAttacking = true;
        diveHitDone = false;
        clearHitAdvance();

        if (typeof setAction === 'function' && typeof ACTIONS !== 'undefined') {
            setAction(ACTIONS.DASH, false);
        }

        const forwardDir = getForwardDirectionFromCamera();
        dashDirection.copy(forwardDir);
        activeGroup.rotation.y = Math.atan2(forwardDir.x, forwardDir.z);
        window.velocityY = DIVE_DOWN_VELOCITY;
        return;
    }

    executePlayerAttack();
}

function handleJumpPress() {
    if (isPlayerLocked()) return;
    if (typeof setAction === 'function' && typeof ACTIONS !== 'undefined') {
        setAction(ACTIONS.SALTAR, true);
    }
    if (window.isGrounded && typeof jumpForce !== 'undefined') {
        resetAirDiveState();
        window.velocityY = jumpForce;
        window.isGrounded = false;
    }
}

function handleJumpRelease() {
    if (typeof setAction === 'function' && typeof ACTIONS !== 'undefined') {
        setAction(ACTIONS.SALTAR, false);
    }
}

function handleDashPress() {
    const activeGroup = getActivePlayerGroup();
    if (isPlayerLocked(activeGroup)) return;

    const activeAct = window.activeActions || 0;
    const actBits = window.ACTIONS || {};

    if (isDashing) {
        isDashing = false;
        isBackDashing = false;
        backDashHitDone = false;
        dashTimer = 0;
        if (typeof setAction === 'function' && actBits.DASH) setAction(actBits.DASH, false);
        return;
    }

    if ((actBits.BLOQUEAR && (activeAct & actBits.BLOQUEAR)) || !canDash) return;

    clearHitAdvance();
    if (typeof setAction === 'function' && actBits.DASH) setAction(actBits.DASH, true);
    isDashing = true;
    canDash = false;
    isBackDashing = false;
    backDashHitDone = false;
    isDiveAttacking = false;
    diveHitDone = false;

    const baseDuration = typeof DASH_DURATION !== 'undefined' ? DASH_DURATION : 0.2;
    const baseCooldown = typeof DASH_COOLDOWN !== 'undefined' ? DASH_COOLDOWN : 1200;

    if (!window.isGrounded) {
        isAirDashAscent = true;
        dashTimer = baseDuration * 0.5;
        window.velocityY = AIR_DASH_UP_FORCE;
    } else {
        isAirDashAscent = false;
        dashTimer = baseDuration * 1.15;
    }

    if (window.Cooldowns) {
        window.Cooldowns.triggerCooldown('dashCd', baseCooldown / 1000, () => { canDash = true; });
    } else {
        setTimeout(() => { canDash = true; }, baseCooldown);
    }

    const hasJoystickInput = (actBits.JOYSTICK && (activeAct & actBits.JOYSTICK)) &&
        window.touchState &&
        (Math.abs(window.touchState.inputX) > 0.1 || Math.abs(window.touchState.inputY) > 0.1);

    if (hasJoystickInput) {
        window.isJoystickDash = true;
        window.dashJoystickAngle = Math.atan2(-window.touchState.inputY, window.touchState.inputX);

        if (window.touchState.inputY > 0.3) {
            isBackDashing = true;
        }
    } else {
        window.isJoystickDash = false;
        if (activeGroup) {
            dashDirection.set(Math.sin(activeGroup.rotation.y), 0, Math.cos(activeGroup.rotation.y)).normalize();
        }
    }
}

function handleDashRelease() {
    if (typeof setAction === 'function' && typeof ACTIONS !== 'undefined') {
        setAction(ACTIONS.DASH, false);
    }
}

function handleUltiPress() {
    const activeGroup = getActivePlayerGroup();
    if (isPlayerLocked(activeGroup)) return;

    const activeAct = window.activeActions || 0;
    const actBits = window.ACTIONS || {};

    if ((actBits.BLOQUEAR && (activeAct & actBits.BLOQUEAR)) || (window.ultiCharge || 0) < 100) return;

    clearHitAdvance();
    if (typeof setAction === 'function' && actBits.ULTI) setAction(actBits.ULTI, true);
    if (typeof resetUltiCharge === 'function') resetUltiCharge();
    if (typeof window.spawnAttackHitbox === 'function' && activeGroup) {
        window.spawnAttackHitbox(activeGroup.position, activeGroup.rotation.y, 3.5, 2.5, 4.0, 500);
    }
}

function handleUltiRelease() {
    if (typeof setAction === 'function' && typeof ACTIONS !== 'undefined') {
        setAction(ACTIONS.ULTI, false);
    }
}

function triggerSkillAction(actIndex, isPressed) {
    const activeGroup = getActivePlayerGroup();
    if (!activeGroup || isPlayerLocked(activeGroup)) return;

    if (actIndex === 2 && window.currentCharacter === 'Kai') {
        if (isPressed) {
            if (typeof startKaiAct2Charge === 'function') {
                startKaiAct2Charge(window.activeActions, window.currentCharacter);
            }
        } else {
            if (typeof releaseKaiAct2Charge === 'function') {
                releaseKaiAct2Charge(activeGroup, scene, window.activeActions, window.currentCharacter);
                if (typeof window.spawnAttackHitbox === 'function') {
                    window.spawnAttackHitbox(activeGroup.position, activeGroup.rotation.y, 2.2, 1.8, 2.8, 300);
                }
            }
        }
        return;
    }

    if (typeof executeCharacterSkill === 'function') {
        executeCharacterSkill(actIndex, isPressed, activeGroup, scene, window.activeActions);
        if (isPressed && typeof window.spawnAttackHitbox === 'function') {
            window.spawnAttackHitbox(activeGroup.position, activeGroup.rotation.y, 2.2, 1.8, 2.8, 300);
        }
    }
}

function triggerSpecialAction() {
    const activeGroup = getActivePlayerGroup();
    if (!activeGroup || isPlayerLocked(activeGroup)) return;

    if (typeof executeCharacterSpecial === 'function') {
        executeCharacterSpecial(activeGroup, scene);
        if (typeof window.spawnAttackHitbox === 'function') {
            window.spawnAttackHitbox(activeGroup.position, activeGroup.rotation.y, 2.8, 2.0, 3.2, 400);
        }
    }
}

function setMoveDirection(dir, isPressed) {
    if (!window.dpadKeysPressed) {
        window.dpadKeysPressed = { up: false, down: false, left: false, right: false };
    }
    window.dpadKeysPressed[dir] = Boolean(isPressed);

    if (typeof window.updateDpadMovement === 'function') {
        window.updateDpadMovement();
    }

    if (window.touchState && (!window.activeActions || !(window.ACTIONS && (window.activeActions & window.ACTIONS.JOYSTICK)))) {
        const d = window.dpadKeysPressed;
        const x = (d.right ? 1 : 0) - (d.left ? 1 : 0);
        const y = (d.down ? 1 : 0) - (d.up ? 1 : 0);
        const len = Math.hypot(x, y);
        window.touchState.inputX = len > 0 ? x / len : 0;
        window.touchState.inputY = len > 0 ? y / len : 0;
    }
}

function handleActionState(actionKey, isPressed) {
    const actBits = window.ACTIONS || {};

    switch (actionKey) {
        case 'JUMP':
            if (isPressed && isPlayerLocked()) return;
            if (actBits.SALTAR && typeof setAction === 'function') setAction(actBits.SALTAR, isPressed);
            if (isPressed) handleJumpPress();
            else handleJumpRelease();
            break;

        case 'DASH':
            if (isPressed && isPlayerLocked()) return;
            if (actBits.DASH && typeof setAction === 'function') setAction(actBits.DASH, isPressed);
            if (isPressed) handleDashPress();
            else handleDashRelease();
            break;

        case 'ULTI':
            if (isPressed && isPlayerLocked()) return;
            if (actBits.ULTI && typeof setAction === 'function') setAction(actBits.ULTI, isPressed);
            if (isPressed) handleUltiPress();
            else handleUltiRelease();
            break;

        case 'HIT':
            if (isPressed && isPlayerLocked()) return;
            if (actBits.GOLPEAR && typeof setAction === 'function') setAction(actBits.GOLPEAR, isPressed);
            if (isPressed) handleHitInput();
            break;

        case 'BLOCK':
            if (isPressed) clearHitAdvance();
            if (isPressed && isPlayerLocked()) {
                if (actBits.BLOQUEAR && typeof setAction === 'function') setAction(actBits.BLOQUEAR, false);
                return;
            }
            if (actBits.BLOQUEAR && typeof setAction === 'function') setAction(actBits.BLOQUEAR, isPressed);
            break;

        case 'SPEC':
            if (isPressed && isPlayerLocked()) return;
            if (actBits.ESPECIAL && typeof setAction === 'function') setAction(actBits.ESPECIAL, isPressed);
            if (isPressed) triggerSpecialAction();
            break;

        case 'ACT1':
        case 'ACT2':
        case 'ACT3':
        case 'ACT4': {
            if (isPressed && isPlayerLocked()) return;
            const idx = Number(actionKey.replace('ACT', ''));
            const bit = actBits[actionKey];
            if (bit && typeof setAction === 'function') setAction(bit, isPressed);
            triggerSkillAction(idx, isPressed);
            break;
        }

        default:
            break;
    }
}

const playerControlAPI = {
    setMoveDirection,
    handleActionState,
    jumpPress: handleJumpPress,
    jumpRelease: handleJumpRelease,
    dashPress: handleDashPress,
    dashRelease: handleDashRelease,
    ultiPress: handleUltiPress,
    ultiRelease: handleUltiRelease,
    hitPress: handleHitInput,
    specPress: triggerSpecialAction,
    skillPress: (index) => triggerSkillAction(index, true),
    skillRelease: (index) => triggerSkillAction(index, false)
};

window.playerControl = playerControlAPI;
window.pcControls = playerControlAPI;

function initPlayerControls() {
    if (typeof bindEvents !== 'function') return;

    [1, 2, 3, 4].forEach(i => {
        const btn = $(`act${i}`);
        if (btn) {
            bindEvents(btn,
                () => {
                    if (isPlayerLocked()) return;
                    setAction(ACTIONS[`ACT${i}`], true);
                    triggerSkillAction(i, true);
                },
                () => { setAction(ACTIONS[`ACT${i}`], false); triggerSkillAction(i, false); }
            );
        }
    });

    if (DOM.specBtn) {
        bindEvents(DOM.specBtn,
            () => {
                if (isPlayerLocked()) return;
                setAction(ACTIONS.ESPECIAL, true);
                triggerSpecialAction();
            },
            () => setAction(ACTIONS.ESPECIAL, false)
        );
    }

    if (DOM.ultiBtn) {
        bindEvents(DOM.ultiBtn, handleUltiPress, handleUltiRelease);
    }

    if (DOM.hitBtn) bindEvents(DOM.hitBtn, () => handleHitInput(), () => {});

    if (DOM.jumpBtn) bindEvents(DOM.jumpBtn, handleJumpPress, handleJumpRelease);

    if (DOM.blockBtn) {
        bindEvents(DOM.blockBtn,
            () => {
                clearHitAdvance();
                if (isPlayerLocked()) return;
                setAction(ACTIONS.BLOQUEAR, true);
            },
            () => setAction(ACTIONS.BLOQUEAR, false)
        );
    }

    if (DOM.dashBtn) {
        bindEvents(DOM.dashBtn, handleDashPress, handleDashRelease);
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPlayerControls);
} else {
    initPlayerControls();
}

window.updatePlayerMovement = function(delta, isMoving, isBlocking) {
    const activeGroup = getActivePlayerGroup();
    if (!activeGroup) return;

    if (isBlocking || isPlayerLocked(activeGroup)) {
        clearHitAdvance();
    }

    if (isPlayerLocked(activeGroup)) {
        isDashing = false;
        isBackDashing = false;
        isAirDashAscent = false;
        isDiveAttacking = false;
        dashTimer = 0;

        if (typeof setAction === 'function' && typeof ACTIONS !== 'undefined') {
            setAction(ACTIONS.DASH, false);
            setAction(ACTIONS.BLOQUEAR, false);
        }

        if (!(activeGroup.userData?.isDown || activeGroup.userData?.isRagdoll)) {
            if (typeof updatePlayerPhysics === 'function') {
                const physicsResult = updatePlayerPhysics(activeGroup, window.velocityY, gravity, delta, window.isGrounded);
                window.velocityY = physicsResult.velocityY;
                window.isGrounded = physicsResult.isGrounded;
            }
            if (typeof updatePlayerAnimations === 'function') {
                updatePlayerAnimations(activeGroup, false, false, false, window.isGrounded, scene, delta, false);
            }
            if (typeof applyMapBounds === 'function') applyMapBounds(activeGroup, window.isGrounded);
        }
        return;
    }

    if (isDiveAttacking) {
        activeGroup.position.x += dashDirection.x * DIVE_FORWARD_SPEED * delta;
        activeGroup.position.z += dashDirection.z * DIVE_FORWARD_SPEED * delta;

        if (typeof updatePlayerPhysics === 'function') {
            const physicsResult = updatePlayerPhysics(activeGroup, window.velocityY, gravity * 1.4, delta, window.isGrounded);
            window.velocityY = physicsResult.velocityY;
            window.isGrounded = physicsResult.isGrounded;
        } else {
            window.velocityY += gravity * 1.4 * delta;
            activeGroup.position.y += window.velocityY * delta;
            if (activeGroup.position.y <= 0) {
                activeGroup.position.y = 0;
                window.velocityY = 0;
                window.isGrounded = true;
            }
        }

        if (!diveHitDone && typeof checkHitArea === 'function') {
            const hit = checkHitArea(activeGroup, scene, map, grid, 1.45, 95, false);
            if (hit || window.isGrounded) {
                diveHitDone = true;
                executePlayerAttack();
            }
        }

        if (typeof applyMapBounds === 'function') applyMapBounds(activeGroup, window.isGrounded);

        if (window.isGrounded) {
            if (!diveHitDone) {
                diveHitDone = true;
                executePlayerAttack();
            }
            resetAirDiveState();
            if (typeof setAction === 'function' && typeof ACTIONS !== 'undefined') {
                setAction(ACTIONS.SALTAR, false);
            }
        }

        if (typeof updatePlayerAnimations === 'function') {
            updatePlayerAnimations(activeGroup, isMoving, false, isBlocking, window.isGrounded, scene, delta, false);
        }

        activeGroup.rotation.y = Math.atan2(dashDirection.x, dashDirection.z);
        return;
    }

    if (isDashing) {
        dashTimer -= delta;

        if (window.isJoystickDash && window.touchState) {
            const currentCamTheta = window.touchState.camTheta || 0;
            const targetAngle = currentCamTheta + window.dashJoystickAngle;
            dashDirection.set(Math.cos(targetAngle), 0, -Math.sin(targetAngle)).normalize();
        }

        activeGroup.position.x += dashDirection.x * DASH_SPEED * delta;
        activeGroup.position.z += dashDirection.z * DASH_SPEED * delta;

        if (isBackDashing && !backDashHitDone) {
            backDashHitDone = true;

            if (typeof checkHitArea === 'function') {
                checkHitArea(activeGroup, scene, map, grid, 2.0, 120, false);
            }
            if (typeof window.spawnAttackHitbox === 'function') {
                window.spawnAttackHitbox(activeGroup.position, activeGroup.rotation.y, 2.2, 1.8, 2.5, 200);
            }
        }

        if (typeof applyMapBounds === 'function') applyMapBounds(activeGroup, window.isGrounded);

        if (dashTimer <= 0) {
            isDashing = false;
            isBackDashing = false;
            backDashHitDone = false;
            setAction(ACTIONS.DASH, false);
            executePlayerAttack();
        }
    } else if (isMoving && window.touchState) {
        const currentSpeed = isBlocking ? moveSpeed * 0.45 : moveSpeed;
        const joystickAngle = Math.atan2(-window.touchState.inputY, window.touchState.inputX);
        const inputMagnitude = Math.min(1.0, Math.sqrt(window.touchState.inputX * window.touchState.inputX + window.touchState.inputY * window.touchState.inputY));
        const moveAngle = (window.touchState.camTheta || 0) + joystickAngle;

        activeGroup.position.x += Math.cos(moveAngle) * currentSpeed * inputMagnitude * delta;
        activeGroup.position.z -= Math.sin(moveAngle) * currentSpeed * inputMagnitude * delta;
    }

    // Avance fluido tras golpe confirmado (solo si no está bloqueando ni en dash)
    if (!isDashing && !isBlocking && hitAdvanceState.active && hitAdvanceState.remaining > 0.001) {
        hitAdvanceState.elapsed += delta;
        const timeLeft = Math.max(delta, hitAdvanceState.duration - Math.min(hitAdvanceState.elapsed, hitAdvanceState.duration - delta));
        const ratio = Math.min(1, delta / timeLeft);
        const step = hitAdvanceState.remaining * ratio;

        activeGroup.position.x += hitAdvanceState.dirX * step;
        activeGroup.position.z += hitAdvanceState.dirZ * step;
        hitAdvanceState.remaining = Math.max(0, hitAdvanceState.remaining - step);

        if (hitAdvanceState.remaining <= 0.001) {
            clearHitAdvance();
        }
    }

    if (typeof updatePlayerPhysics === 'function') {
        const physicsResult = updatePlayerPhysics(activeGroup, window.velocityY, gravity, delta, window.isGrounded);
        window.velocityY = physicsResult.velocityY;
        window.isGrounded = physicsResult.isGrounded;
    }

    if (window.isGrounded) {
        isAirDashAscent = false;
        setAction(ACTIONS.SALTAR, false);
    }

    if (typeof updatePlayerAnimations === 'function') {
        updatePlayerAnimations(activeGroup, isMoving, isDashing, isBlocking, window.isGrounded, scene, delta, false);
    }

    if (typeof applyMapBounds === 'function') applyMapBounds(activeGroup, window.isGrounded);

    const camThetaVal = window.touchState ? (window.touchState.camTheta || 0) : 0;
    activeGroup.rotation.y = isDashing ? Math.atan2(dashDirection.x, dashDirection.z) : camThetaVal + Math.PI;
};
