// js/input_pc.js

window.pcCameraConfig = window.pcCameraConfig || {
    freeLookWithoutClick: true,
    cameraLockEnabled: true, // Ponlo en false para desactivar el movimiento de cámara
    sensitivityX: 0.0045,
    sensitivityY: 0.0035,
    minPitch: -0.65,
    maxPitch: 1.15,
    usePointerLock: true
};

let lastMouseX = null;
let lastMouseY = null;
let hasMousePos = false;

function ensureTouchStateCamera() {
    if (!window.touchState) {
        window.touchState = {
            inputX: 0,
            inputY: 0,
            camTheta: 0,
            camPhi: 0.35
        };
    }
    if (typeof window.touchState.camTheta !== 'number' || Number.isNaN(window.touchState.camTheta)) {
        window.touchState.camTheta = 0;
    }
    if (typeof window.touchState.camPhi !== 'number' || Number.isNaN(window.touchState.camPhi)) {
        window.touchState.camPhi = 0.35;
    }
}

function applyCameraDelta(dx, dy) {
    const cfg = window.pcCameraConfig;
    if (!cfg || !cfg.cameraLockEnabled) return;

    const settingsModal = document.getElementById('settingsModal');
    const chatBox = document.getElementById('chatBox');
    if (settingsModal && settingsModal.style.display === 'flex') return;
    if (chatBox && chatBox.classList.contains('keyboard-active')) return;

    ensureTouchStateCamera();

    // Evita picos gigantes si el navegador reporta un delta anómalo
    const clampedDx = Math.max(-180, Math.min(180, dx || 0));
    const clampedDy = Math.max(-180, Math.min(180, dy || 0));

    window.touchState.camTheta -= clampedDx * cfg.sensitivityX;
    window.touchState.camPhi = Math.max(
        cfg.minPitch,
        Math.min(cfg.maxPitch, window.touchState.camPhi + clampedDy * cfg.sensitivityY)
    );
}

function requestGamePointerLockIfNeeded(targetEl) {
    const cfg = window.pcCameraConfig;
    if (!cfg || !cfg.usePointerLock || !cfg.cameraLockEnabled) return;

    const canvas = (targetEl && targetEl.tagName === 'CANVAS')
        ? targetEl
        : (window.renderer && window.renderer.domElement) || document.querySelector('canvas');

    if (canvas && document.pointerLockElement !== canvas && typeof canvas.requestPointerLock === 'function') {
        try {
            const promise = canvas.requestPointerLock();
            if (promise && typeof promise.catch === 'function') {
                promise.catch(() => {});
            }
        } catch (_) {}
    }
}

window.addEventListener('mousemove', e => {
    const cfg = window.pcCameraConfig;
    if (!cfg || !cfg.freeLookWithoutClick || !cfg.cameraLockEnabled) {
        hasMousePos = false;
        return;
    }

    const activeTag = document.activeElement ? document.activeElement.tagName : '';
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(activeTag)) {
        hasMousePos = false;
        return;
    }

    let dx = 0;
    let dy = 0;

    if (document.pointerLockElement) {
        dx = typeof e.movementX === 'number' ? e.movementX : 0;
        dy = typeof e.movementY === 'number' ? e.movementY : 0;
    } else if (typeof e.movementX === 'number' && typeof e.movementY === 'number' && (e.movementX !== 0 || e.movementY !== 0)) {
        dx = e.movementX;
        dy = e.movementY;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        hasMousePos = true;
    } else {
        if (!hasMousePos || lastMouseX === null || lastMouseY === null) {
            lastMouseX = e.clientX;
            lastMouseY = e.clientY;
            hasMousePos = true;
            return;
        }
        dx = e.clientX - lastMouseX;
        dy = e.clientY - lastMouseY;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
    }

    applyCameraDelta(dx, dy);
});

window.addEventListener('pointerdown', e => {
    const activeTag = e.target ? e.target.tagName : '';
    const isUI = e.target && e.target.closest && e.target.closest('#settingsModal, #chatBox, button, input, select, textarea');
    if (!isUI && activeTag !== 'INPUT' && activeTag !== 'TEXTAREA') {
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        hasMousePos = true;
        requestGamePointerLockIfNeeded(e.target);
    }
});

// Al salir o volver a entrar a la ventana o borde, resetea la referencia para no dar tirones
window.addEventListener('mouseleave', () => {
    hasMousePos = false;
});

window.addEventListener('mouseenter', e => {
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
    hasMousePos = true;
});

window.addEventListener('blur', () => {
    hasMousePos = false;
});

function toggleSettingsModalPC() {
    const settingsModal = document.getElementById('settingsModal');
    const chatBox = document.getElementById('chatBox');
    if (!settingsModal) return;

    const isOpen = settingsModal.style.display === 'flex';
    if (!isOpen && chatBox) {
        chatBox.style.display = 'none';
        chatBox.classList.remove('keyboard-active');
    }
    settingsModal.style.display = isOpen ? 'none' : 'flex';

    if (!isOpen && document.pointerLockElement && document.exitPointerLock) {
        try { document.exitPointerLock(); } catch (_) {}
    }
}

function toggleChatBoxPC() {
    if (typeof window.toggleGameChat === 'function') {
        window.toggleGameChat();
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
        if (settingsModal) settingsModal.style.display = 'none';
        chatBox.style.display = 'flex';
        if (chatInput) setTimeout(() => chatInput.focus(), 10);
        if (document.pointerLockElement && document.exitPointerLock) {
            try { document.exitPointerLock(); } catch (_) {}
        }
    }
}

function triggerPCAbilityHook(actionName, isPressing) {
    if (!isPressing) return;

    const pGroup = window.playerGroup;
    const sc = window.scene;

    if (actionName === 'JUMP') {
        if (window.pcControls && typeof window.pcControls.jumpPress === 'function') {
            window.pcControls.jumpPress();
        } else if (typeof window.setAction === 'function' && window.ACTIONS) {
            window.setAction(window.ACTIONS.SALTAR, true);
        }
    } else if (actionName === 'DASH') {
        if (window.pcControls && typeof window.pcControls.dashPress === 'function') {
            window.pcControls.dashPress();
        } else if (typeof window.setAction === 'function' && window.ACTIONS) {
            window.setAction(window.ACTIONS.DASH, true);
        }
    } else if (actionName === 'ULTI') {
        if (window.pcControls && typeof window.pcControls.ultiPress === 'function') {
            window.pcControls.ultiPress();
        } else if (typeof window.setAction === 'function' && window.ACTIONS) {
            window.setAction(window.ACTIONS.ULTI, true);
        }
    } else if (actionName === 'HIT') {
        if (window.pcControls && typeof window.pcControls.hitPress === 'function') {
            window.pcControls.hitPress();
        } else if (typeof window.triggerAttack === 'function' && window.combatState) {
            window.triggerAttack(pGroup, sc, window.map, window.grid, window.combatState);
        }
    } else if (actionName === 'SPEC') {
        if (typeof window.executeCharacterSpecial === 'function') {
            window.executeCharacterSpecial(pGroup, sc);
        }
    } else if (actionName === 'ACT1') {
        if (typeof window.executeCharacterSkill === 'function') {
            window.executeCharacterSkill(1, true, pGroup, sc);
        }
    } else if (actionName === 'ACT2') {
        if (typeof window.executeCharacterSkill === 'function') {
            window.executeCharacterSkill(2, true, pGroup, sc);
        }
    } else if (actionName === 'ACT3') {
        if (typeof window.executeCharacterSkill === 'function') {
            window.executeCharacterSkill(3, true, pGroup, sc);
        }
    } else if (actionName === 'ACT4') {
        if (typeof window.executeCharacterSkill === 'function') {
            window.executeCharacterSkill(4, true, pGroup, sc);
        }
    }
}

function releasePCAbilityHook(actionName) {
    const pGroup = window.playerGroup;
    const sc = window.scene;

    if (actionName === 'JUMP') {
        if (window.pcControls && typeof window.pcControls.jumpRelease === 'function') {
            window.pcControls.jumpRelease();
        } else if (typeof window.setAction === 'function' && window.ACTIONS) {
            window.setAction(window.ACTIONS.SALTAR, false);
        }
    } else if (actionName === 'DASH') {
        if (window.pcControls && typeof window.pcControls.dashRelease === 'function') {
            window.pcControls.dashRelease();
        } else if (typeof window.setAction === 'function' && window.ACTIONS) {
            window.setAction(window.ACTIONS.DASH, false);
        }
    } else if (actionName === 'ULTI') {
        if (window.pcControls && typeof window.pcControls.ultiRelease === 'function') {
            window.pcControls.ultiRelease();
        } else if (typeof window.setAction === 'function' && window.ACTIONS) {
            window.setAction(window.ACTIONS.ULTI, false);
        }
    } else if (actionName === 'ACT4') {
        if (typeof window.executeCharacterSkill === 'function') {
            window.executeCharacterSkill(4, false, pGroup, sc);
        }
    }
}

// --- MAPEO DE TECLAS PC ---
// Spec = E | Jump = Space | Ultimate = U (y G) | ATC1 = 1 | ATC2 = 2 | ATC3 = 3 | ATC4 = 4
// Chat = C | Pantalla completa/minimizar = P y F12 | Block = X | Hit = Q | Configuraciones = O | Dash = F
function getActionFromKey(e) {
    const code = e.code || '';
    const key = (e.key || '').toLowerCase();

    // Movimiento (WASD / Flechas)
    if (code === 'KeyW' || code === 'ArrowUp' || key === 'w' || key === 'arrowup') return { type: 'move', dir: 'up' };
    if (code === 'KeyS' || code === 'ArrowDown' || key === 's' || key === 'arrowdown') return { type: 'move', dir: 'down' };
    if (code === 'KeyA' || code === 'ArrowLeft' || key === 'a' || key === 'arrowleft') return { type: 'move', dir: 'left' };
    if (code === 'KeyD' || code === 'ArrowRight' || key === 'd' || key === 'arrowright') return { type: 'move', dir: 'right' };

    // Acciones de combate y movimiento
    if (code === 'Space' || key === ' ') return { type: 'bit', bit: window.ACTIONS.SALTAR, skill: 'JUMP' };
    if (code === 'KeyE' || key === 'e') return { type: 'bit', bit: window.ACTIONS.ESPECIAL, skill: 'SPEC' };
    if (code === 'KeyU' || key === 'u' || code === 'KeyG' || key === 'g') return { type: 'bit', bit: window.ACTIONS.ULTI, skill: 'ULTI' };
    if (code === 'KeyX' || key === 'x') return { type: 'bit', bit: window.ACTIONS.BLOQUEAR, skill: 'BLOCK' };
    if (code === 'KeyQ' || key === 'q') return { type: 'bit', bit: window.ACTIONS.GOLPEAR, skill: 'HIT' };
    if (code === 'KeyF' || key === 'f') return { type: 'bit', bit: window.ACTIONS.DASH, skill: 'DASH' };

    // Habilidades 1 - 4
    if (code === 'Digit1' || code === 'Numpad1' || key === '1') return { type: 'bit', bit: window.ACTIONS.ACT1, skill: 'ACT1' };
    if (code === 'Digit2' || code === 'Numpad2' || key === '2') return { type: 'bit', bit: window.ACTIONS.ACT2, skill: 'ACT2' };
    if (code === 'Digit3' || code === 'Numpad3' || key === '3') return { type: 'bit', bit: window.ACTIONS.ACT3, skill: 'ACT3' };
    if (code === 'Digit4' || code === 'Numpad4' || key === '4') return { type: 'bit', bit: window.ACTIONS.ACT4, skill: 'ACT4' };

    // Interfaz (Chat, Configuraciones, Pantalla completa/minimizar)
    if (code === 'KeyC' || key === 'c') return { type: 'toggle', target: 'chat' };
    if (code === 'KeyO' || key === 'o') return { type: 'toggle', target: 'settings' };
    if (code === 'KeyP' || key === 'p' || code === 'F12' || key === 'f12') return { type: 'toggle', target: 'fullscreen' };

    return null;
}

window.addEventListener('keydown', e => {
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
        if (action.target === 'fullscreen') {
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
        window.dpadKeysPressed = window.dpadKeysPressed || {};
        window.dpadKeysPressed[action.dir] = true;
        if (typeof window.updateDpadMovement === 'function') window.updateDpadMovement();
    } else if (action.type === 'bit') {
        if (action.bit === window.ACTIONS.SALTAR) e.preventDefault();
        window.setAction(action.bit, true);
        if (!e.repeat && action.skill) {
            triggerPCAbilityHook(action.skill, true);
        }
    }
});

window.addEventListener('keyup', e => {
    const activeTag = document.activeElement ? document.activeElement.tagName : '';
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(activeTag)) return;

    const action = getActionFromKey(e);
    if (!action) return;

    if (action.type === 'move') {
        window.dpadKeysPressed = window.dpadKeysPressed || {};
        window.dpadKeysPressed[action.dir] = false;
        if (typeof window.updateDpadMovement === 'function') window.updateDpadMovement();
    } else if (action.type === 'bit') {
        window.setAction(action.bit, false);
        if (action.skill) {
            releasePCAbilityHook(action.skill);
        }
    }
});

