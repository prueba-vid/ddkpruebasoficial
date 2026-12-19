// js/input_pc.js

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
    if (code === 'Space' || key === ' ') return { type: 'action', action: 'JUMP' };
    if (code === 'KeyE' || key === 'e') return { type: 'action', action: 'SPEC' };
    if (code === 'KeyU' || key === 'u' || code === 'KeyG' || key === 'g') return { type: 'action', action: 'ULTI' };
    if (code === 'KeyX' || key === 'x') return { type: 'action', action: 'BLOCK' };
    if (code === 'KeyQ' || key === 'q') return { type: 'action', action: 'HIT' };
    if (code === 'KeyF' || key === 'f') return { type: 'action', action: 'DASH' };

    // Habilidades 1 - 4
    if (code === 'Digit1' || code === 'Numpad1' || key === '1') return { type: 'action', action: 'ACT1' };
    if (code === 'Digit2' || code === 'Numpad2' || key === '2') return { type: 'action', action: 'ACT2' };
    if (code === 'Digit3' || code === 'Numpad3' || key === '3') return { type: 'action', action: 'ACT3' };
    if (code === 'Digit4' || code === 'Numpad4' || key === '4') return { type: 'action', action: 'ACT4' };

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
        dispatchMoveToPlayerControl(action.dir, true);
    } else if (action.type === 'action') {
        if (action.action === 'JUMP') e.preventDefault();
        if (e.repeat) return;
        dispatchActionToPlayerControl(action.action, true);
    }
});

window.addEventListener('keyup', e => {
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

