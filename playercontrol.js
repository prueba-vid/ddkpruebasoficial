// js/playercontrol.js

let isBackDashing = false;
let backDashHitDone = false;
let isAirDashAscent = false;
let isDiveAttacking = false;
let diveHitDone = false;

const AIR_DASH_UP_FORCE = 12.0;
const DIVE_DOWN_VELOCITY = -24.0;
const DIVE_FORWARD_SPEED = 18.0;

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

function executePlayerAttack() {
    const activeGroup = getActivePlayerGroup();
    if (!activeGroup) return;

    activeGroup.userData.isLocalPlayer = true;

    const sc = typeof window.scene !== 'undefined' ? window.scene : (typeof scene !== 'undefined' ? scene : null);
    const mp = typeof window.map !== 'undefined' ? window.map : (typeof map !== 'undefined' ? map : null);
    const gr = typeof window.grid !== 'undefined' ? window.grid : (typeof grid !== 'undefined' ? grid : null);
    const cs = typeof window.combatState !== 'undefined' ? window.combatState : (typeof combatState !== 'undefined' ? combatState : null);

    if (typeof triggerAttack === 'function') {
        triggerAttack(activeGroup, sc, mp, gr, cs);
    } else if (typeof checkHitArea === 'function') {
        checkHitArea(activeGroup, sc, mp, gr, 1.3, 80, false);
    }

    if (typeof window.spawnAttackHitbox === 'function') {
        window.spawnAttackHitbox(activeGroup.position, activeGroup.rotation.y, 1.8, 1.5, 2.0, 250);
    }
}

function handleHitInput() {
    const activeGroup = getActivePlayerGroup();
    if (!activeGroup) return;

    const inAirDashState = !window.isGrounded && (isAirDashAscent || isDashing || (window.activeActions && window.ACTIONS && (window.activeActions & window.ACTIONS.DASH)));

    if (inAirDashState && !isDiveAttacking) {
        isDashing = false;
        isBackDashing = false;
        backDashHitDone = false;
        isAirDashAscent = false;
        isDiveAttacking = true;
        diveHitDone = false;

        if (typeof setAction === 'function' && typeof ACTIONS !== 'undefined') {
            setAction(ACTIONS.DASH, false);
        }

        const forwardDir = getForwardDirectionFromCamera();
        if (typeof dashDirection !== 'undefined' && dashDirection && typeof dashDirection.copy === 'function') {
            dashDirection.copy(forwardDir);
        }
        activeGroup.rotation.y = Math.atan2(forwardDir.x, forwardDir.z);
        window.velocityY = DIVE_DOWN_VELOCITY;
        return;
    }

    executePlayerAttack();
}

window.handleHitInput = handleHitInput;

function handleJumpPress() {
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
    const activeAct = window.activeActions || 0;
    const actBits = window.ACTIONS || {};
    const activeGroup = getActivePlayerGroup();

    if (isDashing) {
        isDashing = false;
        isBackDashing = false;
        backDashHitDone = false;
        dashTimer = 0;
        if (typeof setAction === 'function' && actBits.DASH) setAction(actBits.DASH, false);
        return;
    }

    if ((actBits.BLOQUEAR && (activeAct & actBits.BLOQUEAR)) || !canDash) return;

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
        if (activeGroup && typeof dashDirection !== 'undefined' && dashDirection) {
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
    const activeAct = window.activeActions || 0;
    const actBits = window.ACTIONS || {};
    const activeGroup = getActivePlayerGroup();

    if ((actBits.BLOQUEAR && (activeAct & actBits.BLOQUEAR)) || (window.ultiCharge || 0) < 100) return;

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

window.pcControls = {
    jumpPress: handleJumpPress,
    jumpRelease: handleJumpRelease,
    dashPress: handleDashPress,
    dashRelease: handleDashRelease,
    ultiPress: handleUltiPress,
    ultiRelease: handleUltiRelease,
    hitPress: handleHitInput
};

function triggerSkillAction(actIndex, isPressed) {
    const activeGroup = getActivePlayerGroup();
    if (!activeGroup) return;

    const sc = typeof window.scene !== 'undefined' ? window.scene : (typeof scene !== 'undefined' ? scene : null);

    if (actIndex === 2 && window.currentCharacter === 'Kai') {
        if (isPressed) {
            if (typeof startKaiAct2Charge === 'function') {
                startKaiAct2Charge(window.activeActions, window.currentCharacter);
            }
        } else {
            if (typeof releaseKaiAct2Charge === 'function') {
                releaseKaiAct2Charge(activeGroup, sc, window.activeActions, window.currentCharacter);
                if (typeof window.spawnAttackHitbox === 'function') {
                    window.spawnAttackHitbox(activeGroup.position, activeGroup.rotation.y, 2.2, 1.8, 2.8, 300);
                }
            }
        }
        return;
    }

    if (typeof executeCharacterSkill === 'function') {
        executeCharacterSkill(actIndex, isPressed, activeGroup, sc, window.activeActions);
        if (isPressed && typeof window.spawnAttackHitbox === 'function') {
            window.spawnAttackHitbox(activeGroup.position, activeGroup.rotation.y, 2.2, 1.8, 2.8, 300);
        }
    }
}

function triggerSpecialAction() {
    const activeGroup = getActivePlayerGroup();
    if (!activeGroup) return;

    const sc = typeof window.scene !== 'undefined' ? window.scene : (typeof scene !== 'undefined' ? scene : null);

    if (typeof executeCharacterSpecial === 'function') {
        executeCharacterSpecial(activeGroup, sc);
        if (typeof window.spawnAttackHitbox === 'function') {
            window.spawnAttackHitbox(activeGroup.position, activeGroup.rotation.y, 2.8, 2.0, 3.2, 400);
        }
    }
}

function initPlayerControls() {
    if (typeof bindEvents !== 'function') return;

    [1, 2, 3, 4].forEach(i => {
        const btn = $(`act${i}`);
        if (btn) {
            bindEvents(btn,
                () => { setAction(ACTIONS[`ACT${i}`], true); triggerSkillAction(i, true); },
                () => { setAction(ACTIONS[`ACT${i}`], false); triggerSkillAction(i, false); }
            );
        }
    });

    if (DOM.specBtn) {
        bindEvents(DOM.specBtn,
            () => { setAction(ACTIONS.ESPECIAL, true); triggerSpecialAction(); },
            () => setAction(ACTIONS.ESPECIAL, false)
        );
    }

    if (DOM.ultiBtn) {
        bindEvents(DOM.ultiBtn, handleUltiPress, handleUltiRelease);
    }

    if (DOM.hitBtn) bindEvents(DOM.hitBtn, () => handleHitInput(), () => {});

    if (DOM.jumpBtn) bindEvents(DOM.jumpBtn, handleJumpPress, handleJumpRelease);

    if (DOM.blockBtn) bindEvents(DOM.blockBtn, () => setAction(ACTIONS.BLOQUEAR, true), () => setAction(ACTIONS.BLOQUEAR, false));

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

    const sc = typeof window.scene !== 'undefined' ? window.scene : (typeof scene !== 'undefined' ? scene : null);
    const mp = typeof window.map !== 'undefined' ? window.map : (typeof map !== 'undefined' ? map : null);
    const gr = typeof window.grid !== 'undefined' ? window.grid : (typeof grid !== 'undefined' ? grid : null);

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
            const hit = checkHitArea(activeGroup, sc, mp, gr, 1.45, 95, false);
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
            updatePlayerAnimations(activeGroup, isMoving, false, isBlocking, window.isGrounded, sc, delta, false);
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
                checkHitArea(activeGroup, sc, mp, gr, 2.0, 120, false);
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
        updatePlayerAnimations(activeGroup, isMoving, isDashing, isBlocking, window.isGrounded, sc, delta, false);
    }

    if (typeof applyMapBounds === 'function') applyMapBounds(activeGroup, window.isGrounded);

    const camThetaVal = window.touchState ? (window.touchState.camTheta || 0) : 0;
    activeGroup.rotation.y = isDashing ? Math.atan2(dashDirection.x, dashDirection.z) : camThetaVal + Math.PI;
};

