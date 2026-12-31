// js/input_pc.js

const PC_CAMERA_CONFIG = {
    sensitivityX: 0.0024,
    sensitivityY: 0.0020,
    minPhi: 0.18,
    maxPhi: Math.PI - 0.18,
    invertY: false,
    maxDeltaPerEvent: 140
};

const pcCameraState = {
    enabled: false,
    pointerLocked: false,
    lastClientX: null,
    lastClientY: null,
    pendingDx: 0,
    pendingDy: 0
};

const pcMouseCombatState = {
    hitPressed: false,
    blockPressed: false
};

function ensureTouchCameraState() {
    if (!window.touchState) {
        window.touchState = {
            inputX: 0,
            inputY: 0,
            camTheta: 0,
            camPhi: Math.PI * 0.42
        };
    }
    if (typeof window.touchState.camTheta !== 'number' || !Number.isFinite(window.touchState.camTheta)) {
        window.touchState.camTheta = 0;
    }
    if (typeof window.touchState.camPhi !== 'number' || !Number.isFinite(window.touchState.camPhi)) {
        window.touchState.camPhi = Math.PI * 0.42;
    }
    window.touchState.camPhi = Math.max(
        PC_CAMERA_CONFIG.minPhi,
        Math.min(PC_CAMERA_CONFIG.maxPhi, window.touchState.camPhi)
    );
    return window.touchState;
}

function getCameraTargetElement() {
    const canvas = document.querySelector('canvas');
    return canvas || document.body;
}

function isTypingInUI() {
    const active = document.activeElement;
    if (!active) return false;
    const tag = active.tagName;
    return ['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || active.isContentEditable;
}

function isModalOrChatBlockingCamera() {
    const settingsModal = document.getElementById('settingsModal');
    const chatBox = document.getElementById('chatBox');
    const settingsOpen = settingsModal && getComputedStyle(settingsModal).display !== 'none';
    const chatOpen = chatBox && chatBox.classList.contains('keyboard-active');
    return Boolean(settingsOpen || chatOpen || isTypingInUI());
}

function isClickOnUI(target) {
    if (!target || !(target instanceof Element)) return false;
    if (target.closest('button, input, textarea, select, label, a, [role="button"]')) return true;
    if (target.closest('#settingsModal, #chatBox, .hud-editor, .hud-controls, #touchControls')) return true;
    return false;
}

function releaseMouseCombatActions() {
    if (pcMouseCombatState.hitPressed) {
        pcMouseCombatState.hitPressed = false;
        dispatchActionToPlayerControl('HIT', false);
    }
    if (pcMouseCombatState.blockPressed) {
        pcMouseCombatState.blockPressed = false;
        dispatchActionToPlayerControl('BLOCK', false);
    }
}

function resetCameraPointerBaseline() {
    pcCameraState.lastClientX = null;
    pcCameraState.lastClientY = null;
    pcCameraState.pendingDx = 0;
    pcCameraState.pendingDy = 0;
}

function requestCameraPointerLock() {
    const target = getCameraTargetElement();
    if (!target || typeof target.requestPointerLock !== 'function') return;

    try {
        const result = target.requestPointerLock();
        if (result && typeof result.catch === 'function') {
            result.catch(() => {
                // Fallback automático a movimiento relativo sin clic
            });
        }
    } catch (_) {
        // Fallback automático a movimiento relativo sin clic
    }
}

function releaseCameraPointerLock() {
    if (document.pointerLockElement && typeof document.exitPointerLock === 'function') {
        try {
            document.exitPointerLock();
        } catch (_) {}
    }
}

function setPCCameraLookEnabled(enabled) {
    ensureTouchCameraState();
    pcCameraState.enabled = Boolean(enabled);
    window.pcCameraLockActive = pcCameraState.enabled;
    resetCameraPointerBaseline();

    if (pcCameraState.enabled) {
        if (!isModalOrChatBlockingCamera()) {
            requestCameraPointerLock();
        }
    } else {
        releaseCameraPointerLock();
    }

    window.dispatchEvent(new CustomEvent('pcCameraLockChanged', {
        detail: { enabled: pcCameraState.enabled, pointerLocked: pcCameraState.pointerLocked }
    }));
}

function togglePCCameraLook() {
    setPCCameraLookEnabled(!pcCameraState.enabled);
}

window.setPCCameraLookEnabled = setPCCameraLookEnabled;
window.togglePCCameraLook = togglePCCameraLook;

function applyCameraDelta(dx, dy) {
    if (!pcCameraState.enabled || !window.isGameStarted || isModalOrChatBlockingCamera()) return;

    const clampedDx = Math.max(-PC_CAMERA_CONFIG.maxDeltaPerEvent, Math.min(PC_CAMERA_CONFIG.maxDeltaPerEvent, dx));
    const clampedDy = Math.max(-PC_CAMERA_CONFIG.maxDeltaPerEvent, Math.min(PC_CAMERA_CONFIG.maxDeltaPerEvent, dy));

    const ts = ensureTouchCameraState();
    ts.camTheta -= clampedDx * PC_CAMERA_CONFIG.sensitivityX;

    // Normaliza camTheta a [-PI, PI] para evitar derivas numéricas largas
    const twoPi = Math.PI * 2;
    ts.camTheta = ((ts.camTheta + Math.PI) % twoPi + twoPi) % twoPi - Math.PI;

    const ySign = PC_CAMERA_CONFIG.invertY ? -1 : 1;
    ts.camPhi += clampedDy * PC_CAMERA_CONFIG.sensitivityY * ySign;
    ts.camPhi = Math.max(PC_CAMERA_CONFIG.minPhi, Math.min(PC_CAMERA_CONFIG.maxPhi, ts.camPhi));
}

function flushPendingCameraDelta() {
    if (pcCameraState.pendingDx !== 0 || pcCameraState.pendingDy !== 0) {
        const dx = pcCameraState.pendingDx;
        const dy = pcCameraState.pendingDy;
        pcCameraState.pendingDx = 0;
        pcCameraState.pendingDy = 0;
        applyCameraDelta(dx, dy);
    }
}

document.addEventListener('pointerlockchange', () => {
    const target = getCameraTargetElement();
    pcCameraState.pointerLocked = document.pointerLockElement === target || Boolean(document.pointerLockElement);
    resetCameraPointerBaseline();
});

document.addEventListener('pointerlockerror', () => {
    pcCameraState.pointerLocked = false;
    resetCameraPointerBaseline();
});

window.addEventListener('mousemove', (e) => {
    if (!pcCameraState.enabled || !window.isGameStarted || isModalOrChatBlockingCamera()) {
        resetCameraPointerBaseline();
        return;
    }

    if (document.pointerLockElement) {
        const dx = typeof e.movementX === 'number' ? e.movementX : 0;
        const dy = typeof e.movementY === 'number' ? e.movementY : 0;
        pcCameraState.pendingDx += dx;
        pcCameraState.pendingDy += dy;
        return;
    }

    // Fallback sin clic si el navegador no concedió Pointer Lock
    if (pcCameraState.lastClientX === null || pcCameraState.lastClientY === null) {
        pcCameraState.lastClientX = e.clientX;
        pcCameraState.lastClientY = e.clientY;
        return;
    }

    const dx = e.clientX - pcCameraState.lastClientX;
    const dy = e.clientY - pcCameraState.lastClientY;
    pcCameraState.lastClientX = e.clientX;
    pcCameraState.lastClientY = e.clientY;

    pcCameraState.pendingDx += dx;
    pcCameraState.pendingDy += dy;
}, { passive: true });

// Controles de combate con ratón (se suman a Q/X o cualquier bind existente)
window.addEventListener('mousedown', (e) => {
    if (window.HUDEditor && window.HUDEditor.listeningAction) return;
    if (!window.isGameStarted || isModalOrChatBlockingCamera()) return;
    if (isClickOnUI(e.target)) return;

    if (e.button === 0) {
        // Clic izquierdo -> HIT
        if (!pcMouseCombatState.hitPressed) {
            pcMouseCombatState.hitPressed = true;
            dispatchActionToPlayerControl('HIT', true);
        }
        // Si quisieras activar BLOCK también con clic izquierdo, descomenta:
        // if (!pcMouseCombatState.blockPressed) {
        //     pcMouseCombatState.blockPressed = true;
        //     dispatchActionToPlayerControl('BLOCK', true);
        // }
    } else if (e.button === 2) {
        // Clic derecho -> BLOCK
        if (!pcMouseCombatState.blockPressed) {
            pcMouseCombatState.blockPressed = true;
            dispatchActionToPlayerControl('BLOCK', true);
        }
    }
});

window.addEventListener('mouseup', (e) => {
    if (e.button === 0 && pcMouseCombatState.hitPressed) {
        pcMouseCombatState.hitPressed = false;
        dispatchActionToPlayerControl('HIT', false);
    } else if (e.button === 2 && pcMouseCombatState.blockPressed) {
        pcMouseCombatState.blockPressed = false;
        dispatchActionToPlayerControl('BLOCK', false);
    }
});

window.addEventListener('contextmenu', (e) => {
    if (!window.isGameStarted || isModalOrChatBlockingCamera()) return;
    if (isClickOnUI(e.target)) return;
    e.preventDefault();
});

window.addEventListener('blur', () => {
    releaseMouseCombatActions();
    resetCameraPointerBaseline();
    if (pcCameraState.enabled) {
        setPCCameraLookEnabled(false);
    }
});

document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
        releaseMouseCombatActions();
        resetCameraPointerBaseline();
        if (pcCameraState.enabled) {
            setPCCameraLookEnabled(false);
        }
    }
});

// Aplica deltas acumulados sincronizado con frames para evitar tirones
function pcCameraFrameTick() {
    flushPendingCameraDelta();
    requestAnimationFrame(pcCameraFrameTick);
}
requestAnimationFrame(pcCameraFrameTick);

function toggleSettingsModalPC() {
    const settingsModal = document.getElementById('settingsModal');
    const chatBox = document.getElementById('chatBox');
    if (!settingsModal) return;

    const isOpen = settingsModal.style.display === 'flex';
    if (!isOpen && chatBox) {
        chatBox.style.display = 'none';
        chatBox.classList.remove('keyboard-active');
    }
    if (!isOpen) {
        releaseMouseCombatActions();
        if (pcCameraState.enabled) setPCCameraLookEnabled(false);
    }
    settingsModal.style.display = isOpen ? 'none' : 'flex';
}

function toggleChatBoxPC() {
    if (typeof window.toggleGameChat === 'function') {
        releaseMouseCombatActions();
        window.toggleGameChat();
        if (pcCameraState.enabled && isModalOrChatBlockingCamera()) {
            setPCCameraLookEnabled(false);
        }
        return;
    }
    const chatBox = document.getElementById('chatBox');
    const chatInput = document.getElementById('chatInput');
    const settingsModal = document.getElementById('settingsModal');
    if (!chatBox) return;

    const isOpen = chatBox.style.display === 'flex';
    if (isOpen) {
        chatBox.style.display = 'none';
        chatBox.classList.remove('keyboard-active');
        if (chatInput) chatInput.blur();
    } else {
        releaseMouseCombatActions();
        if (settingsModal) settingsModal.style.display = 'none';
        if (pcCameraState.enabled) setPCCameraLookEnabled(false);
        chatBox.style.display = 'flex';
        if (chatInput) setTimeout(() => chatInput.focus(), 10);
    }
}

function dispatchMoveToPlayerControl(dir, isPressed) {
    const ctrl = window.playerControl || window.pcControls;
    if (ctrl && typeof ctrl.setMoveDirection === 'function') {
        ctrl.setMoveDirection(dir, isPressed);
        return;
    }
    if (!window.dpadKeysPressed) window.dpadKeysPressed = {};
    window.dpadKeysPressed[dir] = isPressed;
    if (typeof window.updateDpadMovement === 'function') window.updateDpadMovement();
}

function dispatchActionToPlayerControl(actionKey, isPressed) {
    const ctrl = window.playerControl || window.pcControls;
    if (ctrl && typeof ctrl.handleActionState === 'function') {
        ctrl.handleActionState(actionKey, isPressed);
        return;
    }

    const actBits = window.ACTIONS || {};
    const bitMap = {
        JUMP: actBits.SALTAR,
        SPEC: actBits.ESPECIAL,
        ULTI: actBits.ULTI,
        BLOCK: actBits.BLOQUEAR,
        HIT: actBits.GOLPEAR,
        DASH: actBits.DASH,
        ACT1: actBits.ACT1,
        ACT2: actBits.ACT2,
        ACT3: actBits.ACT3,
        ACT4: actBits.ACT4
    };
    if (bitMap[actionKey] && typeof window.setAction === 'function') {
        window.setAction(bitMap[actionKey], isPressed);
    }
}

function getActionFromKey(e) {
    if (window.HUDEditor && window.HUDEditor.listeningAction) return null;

    if (window.HUDKeybinds && typeof window.HUDKeybinds.getActionForEvent === 'function') {
        const customBind = window.HUDKeybinds.getActionForEvent(e);
        if (customBind) return customBind;
    }

    const code = e.code || '';
    const key = (e.key || '').toLowerCase();

    if (code === 'KeyL' || key === 'l') return { type: 'toggle', target: 'camera_lock' };

    if (code === 'Digit1' || code === 'Numpad1' || key === '1') return { type: 'action', action: 'ACT1' };
    if (code === 'Digit2' || code === 'Numpad2' || key === '2') return { type: 'action', action: 'ACT2' };
    if (code === 'Digit3' || code === 'Numpad3' || key === '3') return { type: 'action', action: 'ACT3' };
    if (code === 'Digit4' || code === 'Numpad4' || key === '4') return { type: 'action', action: 'ACT4' };

    if (code === 'KeyC' || key === 'c') return { type: 'toggle', target: 'chat' };
    if (code === 'KeyO' || key === 'o') return { type: 'toggle', target: 'settings' };
    if (code === 'KeyP' || key === 'p' || code === 'F12' || key === 'f12') return { type: 'toggle', target: 'fullscreen' };

    return null;
}

window.addEventListener('keydown', e => {
    if (window.HUDEditor && window.HUDEditor.listeningAction) return;

    const activeTag = document.activeElement ? document.activeElement.tagName : '';
    const isTyping = ['INPUT', 'TEXTAREA', 'SELECT'].includes(activeTag);

    if (isTyping) {
        if (e.key === 'Escape' && document.activeElement.id === 'chatInput') {
            toggleChatBoxPC();
        }
        return;
    }

    const action = getActionFromKey(e);
    if (!action) return;

    if (action.type === 'toggle') {
        if (e.repeat) return;
        if (action.target === 'camera_lock') {
            e.preventDefault();
            togglePCCameraLook();
        } else if (action.target === 'fullscreen') {
            e.preventDefault();
            if (typeof window.toggleFullscreenUI === 'function') window.toggleFullscreenUI();
        } else if (action.target === 'settings') {
            e.preventDefault();
            toggleSettingsModalPC();
        } else if (action.target === 'chat') {
            e.preventDefault();
            toggleChatBoxPC();
        }
        return;
    }

    if (action.type === 'move') {
        dispatchMoveToPlayerControl(action.dir, true);
    } else if (action.type === 'action') {
        if (action.action === 'JUMP') e.preventDefault();
        if (e.repeat) return;
        dispatchActionToPlayerControl(action.action, true);
    }
});

window.addEventListener('keyup', e => {
    if (window.HUDEditor && window.HUDEditor.listeningAction) return;

    const activeTag = document.activeElement ? document.activeElement.tagName : '';
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(activeTag)) return;

    const action = getActionFromKey(e);
    if (!action) return;

    if (action.type === 'move') {
        dispatchMoveToPlayerControl(action.dir, false);
    } else if (action.type === 'action') {
        dispatchActionToPlayerControl(action.action, false);
    }
});

