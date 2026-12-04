// UI.js

['gesturestart', 'gesturechange', 'gestureend'].forEach(evt => {
    document.addEventListener(evt, e => e.preventDefault(), { passive: false });
});

window.ACTIONS = { 
    JOYSTICK: 1, SALTAR: 2, GOLPEAR: 4, ACT1: 8, ACT2: 16, 
    ACT3: 32, ACT4: 64, MINIMIZAR: 128, LISTADE_LISTA: 256, 
    DASH: 512, BLOQUEAR: 1024, ULTI: 2048, ESPECIAL: 4096 
};

window.activeActions = 0;
window.ultiCharge = 0;
window.isDpadMode = false;

function getSavedCharacterName() {
    const savedSkin = (localStorage.getItem('selectedSkin') || 'clasica').toLowerCase();
    if (savedSkin.includes('funetsu')) return 'Funetsu';
    if (savedSkin.includes('arisa')) return 'Arisa';
    if (savedSkin.includes('itsuki')) return 'Itsuki';
    if (savedSkin.includes('ryu')) return 'Ryu';
    if (savedSkin.includes('kenji')) return 'Kenji';
    if (savedSkin.includes('elegancia')) return 'Elegancia';
    return 'Kai';
}

window.currentCharacter = getSavedCharacterName();

window.setAction = (bit, active) => {
    window.activeActions = active ? (window.activeActions | bit) : (window.activeActions & ~bit);
};

window.Cooldowns = {
    intervals: {},
    triggerCooldown: function(overlayId, durationSeconds, onComplete) {
        const overlay = document.getElementById(overlayId);
        if (!overlay) return;

        if (this.intervals[overlayId]) {
            clearInterval(this.intervals[overlayId]);
        }

        let timeLeft = durationSeconds;
        overlay.style.display = 'flex';
        overlay.textContent = timeLeft.toFixed(1);

        const startTime = Date.now();
        const endTime = startTime + (durationSeconds * 1000);

        this.intervals[overlayId] = setInterval(() => {
            const now = Date.now();
            const remaining = Math.max(0, (endTime - now) / 1000);
            
            if (remaining <= 0) {
                clearInterval(this.intervals[overlayId]);
                delete this.intervals[overlayId];
                overlay.style.display = 'none';
                overlay.textContent = '';
                if (typeof onComplete === 'function') onComplete();
            } else {
                overlay.textContent = remaining.toFixed(1);
            }
        }, 50);
    }
};

window.$ = id => document.getElementById(id);

window.DOM = { 
    get ultiFill() { return window.$('ultiBarFill'); },
    get ultiBtn() { return window.$('ultiBtn'); },
    get hitBtn() { return window.$('hitBtn'); },
    get jumpBtn() { return window.$('jumpBtn'); },
    get blockBtn() { return window.$('blockBtn'); },
    get dashBtn() { return window.$('dashBtn'); },
    get specBtn() { return window.$('specBtn'); },
    get charLabel() { return window.$('charLabel'); },
    get charDropdown() { return window.$('charDropdown'); },
    get fsBtn() { return window.$('fsBtn'); },
    get joystick() { return window.$('joystick'); },
    get knob() { return window.$('knob'); },
    get warn() { return window.$('warn'); },
    get fpsCounter() { return window.$('fpsCounter'); },
    get toggleDpadBtn() { return window.$('toggleDpadBtn'); },
    get dpadContainer() { return window.$('dpad-container'); }
};

window.addUltiCharge = function(amount) {
    if (window.ultiCharge >= 100) return;
    window.ultiCharge = Math.min(100, window.ultiCharge + amount);
    
    const fillEl = window.DOM.ultiFill;
    const btnEl = window.DOM.ultiBtn;

    if (fillEl) fillEl.style.width = `${window.ultiCharge}%`;
    if (window.ultiCharge >= 100 && btnEl) btnEl.classList.add('ready');
};

window.resetUltiCharge = function() {
    window.ultiCharge = 0;
    const fillEl = window.DOM.ultiFill;
    const btnEl = window.DOM.ultiBtn;

    if (fillEl) fillEl.style.width = '0%';
    if (btnEl) btnEl.classList.remove('ready');
};

window.bindEvents = (el, startFn, endFn) => {
    if (!el) return;
    const handle = (fn, e) => { 
        if (!window.GameConfig?.hudEditing) { 
            if (e.cancelable) e.preventDefault();
            fn(e); 
        } 
    };
    ['touchstart', 'mousedown'].forEach(evt => el.addEventListener(evt, e => handle(startFn, e), { passive: false }));
    ['touchend', 'mouseup', 'touchcancel'].forEach(evt => el.addEventListener(evt, e => handle(endFn, e)));
};

window.touchState = {
    inputX: 0,
    inputY: 0,
    camTheta: 0,
    camPhi: Math.PI / 2.5,
    joystickTouchId: null,
    cameraTouchId: null,
    lastCamX: 0,
    lastCamY: 0,
    isMouseDown: false,
    joystickRect: null
};

const dpadKeysPressed = { up: false, down: false, left: false, right: false };

function updateDpadMovement() {
    let x = 0;
    let y = 0;

    if (dpadKeysPressed.up) y -= 1;
    if (dpadKeysPressed.down) y += 1;
    if (dpadKeysPressed.left) x -= 1;
    if (dpadKeysPressed.right) x += 1;

    window.touchState.inputX = x;
    window.touchState.inputY = y;
    window.setAction(window.ACTIONS.JOYSTICK, (x !== 0 || y !== 0));
}

const resetJoystick = () => { 
    window.touchState.joystickTouchId = null; 
    window.touchState.inputX = 0;
    window.touchState.inputY = 0; 
    const knobEl = window.DOM.knob;
    if (knobEl) knobEl.style.transform = 'translate(0px,0px)'; 
    window.setAction(window.ACTIONS.JOYSTICK, false); 
};

function updateJoystick(touch, rect) {
    if (window.isDpadMode || !rect) return;

    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    let x = touch.clientX - centerX;
    let y = touch.clientY - centerY;
    
    const maxRadius = 30; 
    const distSq = (x * x) + (y * y);
    
    if (distSq > 0) {
        const dist = Math.sqrt(distSq);
        const angle = Math.atan2(y, x);
        const clampedDist = Math.min(dist, maxRadius);
        
        x = Math.cos(angle) * clampedDist;
        y = Math.sin(angle) * clampedDist;
        
        window.touchState.inputX = x / maxRadius;
        window.touchState.inputY = y / maxRadius;
    } else {
        window.touchState.inputX = 0;
        window.touchState.inputY = 0;
    }
    
    const knobEl = window.DOM.knob;
    if (knobEl) {
        knobEl.style.transform = `translate(${x}px, ${y}px)`;
    }
    
    window.setAction(window.ACTIONS.JOYSTICK, (Math.abs(window.touchState.inputX) > 0.05 || Math.abs(window.touchState.inputY) > 0.05));
}

function applyCameraRotation(deltaX, deltaY) {
    const sens = window.GameConfig?.camSensitivity || 1.0;
    window.touchState.camTheta -= deltaX * 0.003 * sens;
    window.touchState.camPhi = Math.max(0.45, Math.min(Math.PI / 1.9, window.touchState.camPhi - deltaY * 0.002 * sens));
}

// --- CONTROLES TÁCTILES Y DE CÁMARA (INTACTOS PARA MÓVIL Y ARRASTRE PC) ---
window.addEventListener('mousedown', e => {
    if (window.GameConfig?.hudEditing) return;
    if (e.target.closest('#right-controls, #action-bar, #top-left-bar, #fsBtn, #settingsModal, #dpad-container, #joystick, #chatBox, #main-menu, #multiplayerModal')) return;

    window.touchState.isMouseDown = true;
    window.touchState.lastCamX = e.clientX;
    window.touchState.lastCamY = e.clientY;
});

window.addEventListener('mousemove', e => {
    if (window.GameConfig?.hudEditing) return;

    if (document.pointerLockElement) {
        applyCameraRotation(e.movementX, e.movementY);
        return;
    }

    if (window.touchState.isMouseDown) {
        const deltaX = e.clientX - window.touchState.lastCamX;
        const deltaY = e.clientY - window.touchState.lastCamY;
        
        applyCameraRotation(deltaX, deltaY);
        
        window.touchState.lastCamX = e.clientX;
        window.touchState.lastCamY = e.clientY;
    }
});

window.addEventListener('mouseup', () => {
    window.touchState.isMouseDown = false;
});

window.addEventListener('touchstart', e => {
    if (window.GameConfig?.hudEditing) return;

    const joystickEl = window.DOM.joystick;
    if (!joystickEl) return;

    window.touchState.joystickRect = joystickEl.getBoundingClientRect();
    const rect = window.touchState.joystickRect;
    const joystickHitboxRadius = 150; 

    for (let i = 0; i < e.changedTouches.length; i++) {
        const touch = e.changedTouches[i];
        if (touch.target.closest('#right-controls, #action-bar, #top-left-bar, #fsBtn, #settingsModal, #dpad-container, #chatBox, #main-menu, #multiplayerModal')) continue;
        
        const distX = touch.clientX - (rect.left + rect.width / 2);
        const distY = touch.clientY - (rect.top + rect.height / 2);
        const touchDistanceSq = (distX * distX) + (distY * distY);
        
        if (!window.isDpadMode && touchDistanceSq < (joystickHitboxRadius * joystickHitboxRadius) && window.touchState.joystickTouchId === null) { 
            window.touchState.joystickTouchId = touch.identifier; 
            updateJoystick(touch, rect); 
        } else if (window.touchState.cameraTouchId === null) { 
            window.touchState.cameraTouchId = touch.identifier; 
            window.touchState.lastCamX = touch.clientX; 
            window.touchState.lastCamY = touch.clientY; 
        }
    }
}, { passive: true });

window.addEventListener('touchmove', e => {
    if (window.GameConfig?.hudEditing) return;

    const rect = window.touchState.joystickRect;
    
    for (let i = 0; i < e.changedTouches.length; i++) {
        const touch = e.changedTouches[i];
        if (!window.isDpadMode && touch.identifier === window.touchState.joystickTouchId) {
            updateJoystick(touch, rect);
        } else if (touch.identifier === window.touchState.cameraTouchId) {
            const deltaX = touch.clientX - window.touchState.lastCamX;
            const deltaY = touch.clientY - window.touchState.lastCamY;
            
            applyCameraRotation(deltaX, deltaY);

            window.touchState.lastCamX = touch.clientX; 
            window.touchState.lastCamY = touch.clientY;
        }
    }
}, { passive: true });

const handleTouchEnd = e => {
    if (window.GameConfig?.hudEditing) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
        const touch = e.changedTouches[i];
        if (!window.isDpadMode && touch.identifier === window.touchState.joystickTouchId) {
            resetJoystick();
        } else if (touch.identifier === window.touchState.cameraTouchId) {
            window.touchState.cameraTouchId = null;
        }
    }
};

window.addEventListener('touchend', handleTouchEnd); 
window.addEventListener('touchcancel', handleTouchEnd);

// --- FUNCIONES AUXILIARES DE UI PARA TECLADO PC ---
function toggleFullscreenPC() {
    const activeFS = !document.fullscreenElement && !document.webkitFullscreenElement;
    window.setAction(window.ACTIONS.MINIMIZAR, activeFS);
    const doc = document.documentElement;
    if (activeFS) {
        if (doc.requestFullscreen) doc.requestFullscreen().catch(() => {});
        else if (doc.webkitRequestFullscreen) doc.webkitRequestFullscreen();
    } else {
        if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
    }
}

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

function triggerPCAbilityHook(actionName, isPressing) {
    if (!isPressing) return;

    const pGroup = window.playerGroup;
    const sc = window.scene;

    if (actionName === 'JUMP') {
        if (window.pcControls && typeof window.pcControls.jumpPress === 'function') {
            window.pcControls.jumpPress();
        } else {
            window.setAction(window.ACTIONS.SALTAR, true);
        }
    } else if (actionName === 'DASH') {
        if (window.pcControls && typeof window.pcControls.dashPress === 'function') {
            window.pcControls.dashPress();
        } else {
            window.setAction(window.ACTIONS.DASH, true);
        }
    } else if (actionName === 'ULTI') {
        if (window.pcControls && typeof window.pcControls.ultiPress === 'function') {
            window.pcControls.ultiPress();
        } else {
            window.setAction(window.ACTIONS.ULTI, true);
        }
    } else if (actionName === 'HIT') {
        if (typeof window.triggerAttack === 'function' && window.combatState) {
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
        } else {
            window.setAction(window.ACTIONS.SALTAR, false);
        }
    } else if (actionName === 'DASH') {
        if (window.pcControls && typeof window.pcControls.dashRelease === 'function') {
            window.pcControls.dashRelease();
        } else {
            window.setAction(window.ACTIONS.DASH, false);
        }
    } else if (actionName === 'ULTI') {
        if (window.pcControls && typeof window.pcControls.ultiRelease === 'function') {
            window.pcControls.ultiRelease();
        } else {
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
            toggleFullscreenPC();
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
        dpadKeysPressed[action.dir] = true;
        updateDpadMovement();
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
        dpadKeysPressed[action.dir] = false;
        updateDpadMovement();
    } else if (action.type === 'bit') {
        window.setAction(action.bit, false);
        if (action.skill) {
            releasePCAbilityHook(action.skill);
        }
    }
});

function setupSkillButtons() {
    const actMap = [
        { id: 'act1', bit: window.ACTIONS.ACT1 },
        { id: 'act2', bit: window.ACTIONS.ACT2 },
        { id: 'act3', bit: window.ACTIONS.ACT3 },
        { id: 'act4', bit: window.ACTIONS.ACT4 },
        { id: 'specBtn', bit: window.ACTIONS.ESPECIAL },
        { id: 'hitBtn', bit: window.ACTIONS.GOLPEAR },
        { id: 'jumpBtn', bit: window.ACTIONS.SALTAR },
        { id: 'blockBtn', bit: window.ACTIONS.BLOQUEAR },
        { id: 'dashBtn', bit: window.ACTIONS.DASH },
        { id: 'ultiBtn', bit: window.ACTIONS.ULTI }
    ];

    actMap.forEach(({ id, bit }) => {
        const btn = window.$(id);
        if (btn) {
            window.bindEvents(
                btn,
                () => window.setAction(bit, true),
                () => window.setAction(bit, false)
            );
        }
    });
}

function setupDpadToggleSystem() {
    const toggleBtn = window.DOM.toggleDpadBtn;
    const joystickEl = window.DOM.joystick;
    const dpadContainer = window.DOM.dpadContainer;

    if (!toggleBtn) return;

    toggleBtn.addEventListener('click', () => {
        window.isDpadMode = !window.isDpadMode;
        resetJoystick();
        
        Object.keys(dpadKeysPressed).forEach(k => dpadKeysPressed[k] = false);
        updateDpadMovement();

        if (window.isDpadMode) {
            toggleBtn.textContent = 'Joystick';
            if (joystickEl) joystickEl.style.display = 'none';
            if (dpadContainer) dpadContainer.style.display = 'block';
        } else {
            toggleBtn.textContent = 'D-Pad';
            if (joystickEl) joystickEl.style.display = 'block';
            if (dpadContainer) dpadContainer.style.display = 'none';
        }
    });

    const dpadButtons = [
        { id: 'dpad-up', dir: 'up' },
        { id: 'dpad-down', dir: 'down' },
        { id: 'dpad-left', dir: 'left' },
        { id: 'dpad-right', dir: 'right' }
    ];

    dpadButtons.forEach(({ id, dir }) => {
        const btn = window.$(id);
        if (btn) {
            window.bindEvents(
                btn,
                () => { dpadKeysPressed[dir] = true; updateDpadMovement(); },
                () => { dpadKeysPressed[dir] = false; updateDpadMovement(); }
            );
        }
    });
}

function setupCharDropdownScroll(dropdownEl) {
    if (!dropdownEl) return;

    let isDragging = false;
    let startY = 0;
    let startScrollTop = 0;

    dropdownEl.addEventListener('touchstart', e => {
        if (e.touches.length !== 1) return;
        isDragging = true;
        startY = e.touches[0].pageY;
        startScrollTop = dropdownEl.scrollTop;
    }, { passive: true });

    dropdownEl.addEventListener('touchmove', e => {
        if (!isDragging || e.touches.length !== 1) return;
        const currentY = e.touches[0].pageY;
        const deltaY = startY - currentY;
        dropdownEl.scrollTop = startScrollTop + deltaY;
    }, { passive: true });

    dropdownEl.addEventListener('touchend', () => { isDragging = false; });
    dropdownEl.addEventListener('touchcancel', () => { isDragging = false; });

    dropdownEl.addEventListener('mousedown', e => {
        isDragging = true;
        startY = e.pageY;
        startScrollTop = dropdownEl.scrollTop;
    });

    window.addEventListener('mousemove', e => {
        if (!isDragging) return;
        const deltaY = startY - e.pageY;
        dropdownEl.scrollTop = startScrollTop + deltaY;
    });

    window.addEventListener('mouseup', () => { isDragging = false; });
}

document.addEventListener('DOMContentLoaded', () => {
    setupSkillButtons();
    setupDpadToggleSystem();

    const charLabelEl = window.DOM.charLabel;
    const charDropdownEl = window.DOM.charDropdown;

    if (charLabelEl) {
        charLabelEl.textContent = window.currentCharacter;
    }

    if (charDropdownEl) {
        setupCharDropdownScroll(charDropdownEl);
    }

    if (charLabelEl && charDropdownEl) {
        charLabelEl.addEventListener('click', () => { 
            const isClosed = charDropdownEl.style.display !== 'flex'; 
            charDropdownEl.style.display = isClosed ? 'flex' : 'none'; 
            window.setAction(window.ACTIONS.LISTADE_LISTA, isClosed); 
        });

        document.querySelectorAll('.char-item').forEach(item => item.addEventListener('click', e => { 
            const shortName = e.target.getAttribute('data-short') || e.target.textContent.trim();
            const skinName = (e.target.getAttribute('data-skin') || shortName).toLowerCase();
            
            window.currentCharacter = shortName; 
            charLabelEl.textContent = window.currentCharacter; 
            charDropdownEl.style.display = 'none'; 
            window.setAction(window.ACTIONS.LISTADE_LISTA, false); 

            if (typeof window.changeCharacter === 'function') {
                window.changeCharacter(skinName);
            }
        }));
    }

    const fsBtnEl = window.DOM.fsBtn;
    if (fsBtnEl) {
        fsBtnEl.addEventListener('click', toggleFullscreenPC);
    }
});
